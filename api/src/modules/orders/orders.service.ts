import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectEntityManager } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';
import { Order, OrderStatus } from '@entities/order.entity';
import { OrderItem } from '@entities/order-item.entity';
import { Cart } from '@entities/cart.entity';
import { CartItem } from '@entities/cart-item.entity';
import { Payment, PaymentStatus } from '@entities/payment.entity';
import {
  ReturnRequest,
  ReturnRequestStatus,
  ReturnRequestType,
} from '@entities/return-request.entity';
import { formatOrderVariantLabel } from '@common/catalog/variant-label.util';
import {
  CreateOrderDto,
  CreateReturnRequestDto,
  GuestOrderLookupDto,
  OrderQueryDto,
  ReviewReturnRequestDto,
  UpdateOrderStatusDto,
  AddressPayloadDto,
  PaymentMethod,
} from '@modules/orders/dto/orders.dto';
import { NotificationsService } from '@modules/notifications/notifications.service';
import { CouponsService } from '@modules/coupons/coupons.service';
import { InventoryService } from '@modules/catalog/inventory.service';
import { CartService } from '@modules/cart/cart.service';
import { PaytrService } from '@modules/payments/paytr.service';
import { MarketplaceService } from '@modules/marketplace/marketplace.service';
import { isStorePickup } from '@common/constants/shipping';
import { SiteSetting } from '@entities/site-setting.entity';
import { paginateResult, PaginatedResult } from '@common/utils/pagination';
import { calculateOrderTax } from '@modules/orders/order-tax';
import { verifyOrderAnalyticsToken } from '@modules/orders/order-analytics';
import { parseMoney } from '@modules/accounting/money';
import { AccountingSettings } from '@entities/accounting-settings.entity';
import {
  calculatePaytrSettlement,
  PaytrSettlement,
} from '@modules/payments/paytr-settlement';

const RETURN_WINDOW_DAYS = 14;

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    @InjectEntityManager() private readonly em: EntityManager,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
    private readonly coupons: CouponsService,
    private readonly inventory: InventoryService,
    private readonly paytr: PaytrService,
    private readonly marketplace: MarketplaceService,
    private readonly cartService: CartService,
  ) {}

  async createFromCart(
    dto: CreateOrderDto,
    userId?: string | null,
    sessionId?: string | null,
    paymentProvider?: PaymentMethod,
    options?: { notifyReceived?: boolean },
  ): Promise<Order> {
    const provider: PaymentMethod =
      dto.paymentMethod ?? paymentProvider ?? 'paytr';
    const offlinePayment = provider === 'cod' || provider === 'bank_transfer';

    if (!userId && !sessionId) {
      throw new BadRequestException('Kullanıcı veya X-Session-Id gerekli');
    }

    let cart: Cart | null = null;
    if (userId) {
      cart = await this.em.findOne(Cart, {
        where: { userId },
        relations: { items: { product: true, variant: true } },
      });
    }
    if ((!cart || !cart.items?.length) && sessionId) {
      cart = await this.em.findOne(Cart, {
        where: { sessionId },
        relations: { items: { product: true, variant: true } },
      });
    }
    if (!cart?.items?.length) {
      throw new BadRequestException('Sepet boş');
    }

    await this.cartService.refreshCampaignPricing(cart);

    await this.inventory.assertCartStock(cart.items);

    const subtotal = cart.items.reduce(
      (sum, item) => sum + Number(item.unitPrice) * item.quantity,
      0,
    );

    let discountAmount = 0;
    let couponCode: string | null = null;

    if (dto.couponCode?.trim()) {
      const preview = await this.coupons.validate(
        {
          code: dto.couponCode.trim(),
          subtotal,
          email: dto.customerEmail,
        },
        userId,
      );
      if (!preview.valid) {
        throw new BadRequestException(preview.message || 'Geçersiz kupon');
      }
      discountAmount = Number(preview.discountAmount);
      couponCode = preview.code;
    }

    const afterDiscount = Math.max(0, subtotal - discountAmount);
    const shippingFee = await this.resolveShippingFee(
      dto.shippingProvider,
      afterDiscount,
      cart.items,
    );
    const orderCurrency = normalizeOrderCurrency(dto.currency);
    const paymentFee = await this.resolvePaymentFee(provider, orderCurrency);
    const { taxAmount, total } = this.calculateTotals(
      cart.items,
      subtotal,
      discountAmount,
      shippingFee,
      paymentFee,
    );

    const pickup = isStorePickup(dto.shippingProvider);
    const shippingAddress = pickup
      ? await this.buildStorePickupAddress(dto)
      : dto.shippingAddress;
    if (!shippingAddress) {
      throw new BadRequestException('Teslimat adresi gerekli');
    }

    const orderNumber = await this.generateOrderNumber();

    const order = await this.em.transaction(async (tx) => {
      const created = tx.create(Order, {
        orderNumber,
        userId: userId ?? null,
        // Kapıda ödeme: sipariş doğrudan hazırlanır. Havale/EFT: ödeme onayına kadar bekler.
        status:
          provider === 'cod'
            ? OrderStatus.PROCESSING
            : OrderStatus.PENDING_PAYMENT,
        customerEmail: dto.customerEmail.toLowerCase().trim(),
        customerName: dto.customerName,
        customerPhone: dto.customerPhone,
        shippingAddress: shippingAddress as unknown as Record<string, string>,
        billingAddress:
          (dto.billingAddress as unknown as Record<string, string>) ?? null,
        subtotal: subtotal.toFixed(2),
        shippingFee: shippingFee.toFixed(2),
        paymentFee: paymentFee.toFixed(2),
        discountAmount: discountAmount.toFixed(2),
        couponCode,
        taxAmount: taxAmount.toFixed(2),
        total: total.toFixed(2),
        currency: orderCurrency,
        locale: (dto.locale || 'tr').trim().toLowerCase().slice(0, 10) || 'tr',
        shippingProvider: dto.shippingProvider ?? null,
        legalAcceptances: dto.legalAcceptances ?? null,
        notes: dto.notes ?? null,
        sourceCartId: cart.id,
      });
      await tx.save(created);

      // Kupon kullanımı ödeme PAID olunca confirm edilir (başarısız ödemede yanmasın)

      const orderItems = cart.items.map((item: CartItem) =>
        tx.create(OrderItem, {
          orderId: created.id,
          productId: item.productId,
          variantId: item.variantId,
          productName: item.product?.name || 'Ürün',
          variantLabel:
            (item.selectionLabel?.trim() ||
              formatOrderVariantLabel(
                item.variant,
                (dto.locale || 'tr').trim().toLowerCase().slice(0, 10) || 'tr',
              )) ?? null,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          vatRate:
            item.product?.vatRate != null &&
            String(item.product.vatRate).trim() !== ''
              ? String(item.product.vatRate)
              : null,
          lineTotal: (Number(item.unitPrice) * item.quantity).toFixed(2),
          imageUrl: item.product?.imageUrl?.trim() || null,
        }),
      );
      await tx.save(orderItems);

      const payment = tx.create(Payment, {
        orderId: created.id,
        provider,
        status: PaymentStatus.PENDING,
        amount: total.toFixed(2),
        currency: orderCurrency,
      });
      await tx.save(payment);

      // Sepet ödeme başarılı olunca temizlenir (PENDING_PAYMENT'da kalır)

      return tx.findOneOrFail(Order, {
        where: { id: created.id },
        relations: { items: true, payment: true },
      });
    });

    if (offlinePayment) {
      // Online ödeme adımı yok: stok, kupon ve sepet sipariş oluşunca işlenir.
      await this.finalizeOfflinePaymentOrder(order);
    }

    try {
      if (options?.notifyReceived !== false) {
        await this.notifyOrderReceived(order.id);
      }
    } catch (err) {
      this.logger.warn(
        `Order received notifications failed for ${order.id}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }

    return order;
  }

  /**
   * Kapıda ödeme / havale-EFT siparişleri için PayTR başarı akışındaki yan etkileri uygular
   * (stok düşümü, kupon kullanımı, sepet temizliği). Hatalar siparişi bozmaz, loglanır.
   */
  private async finalizeOfflinePaymentOrder(order: Order): Promise<void> {
    const steps: Array<[string, () => Promise<unknown>]> = [
      ['stock', () => this.inventory.decrementForPaidOrder(order.id)],
      ['coupon', () => this.coupons.confirmRedemptionForPaidOrder(order.id)],
      ['cart', () => this.cartService.clearCartById(order.sourceCartId)],
    ];
    for (const [name, run] of steps) {
      try {
        await run();
      } catch (err) {
        this.logger.error(
          `Offline payment order ${order.id} ${name} step failed: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }
  }

  async notifyOrderReceived(orderId: string) {
    const order = await this.em.findOne(Order, {
      where: { id: orderId },
      select: { id: true, status: true },
    });
    await this.notifications.enqueueOrderStatus(
      orderId,
      'order_received',
      ['email', 'whatsapp'],
      {
        status: order?.status ?? OrderStatus.PENDING_PAYMENT,
      },
    );
    await this.notifications.enqueueOrderOpsAlert(orderId, 'received');
  }

  /** Ödeme başlatılamadığında pending siparişi iptal eder. */
  async abandonPendingPaymentOrder(orderId: string) {
    const order = await this.em.findOne(Order, {
      where: { id: orderId },
      relations: { payment: true },
    });
    if (!order || order.status !== OrderStatus.PENDING_PAYMENT) {
      return;
    }
    order.status = OrderStatus.CANCELLED;
    if (order.payment) {
      order.payment.status = PaymentStatus.FAILED;
      await this.em.save(order.payment);
    }
    await this.em.save(order);
  }

  async listForUser(userId: string): Promise<Order[]> {
    return this.em.find(Order, {
      where: { userId },
      relations: { items: true, payment: true, shipments: true },
      order: { createdAt: 'DESC' },
    });
  }

  async listAllAdmin(
    query: OrderQueryDto = {},
  ): Promise<PaginatedResult<Order>> {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit =
      query.limit && query.limit > 0 ? Math.min(query.limit, 100) : 20;

    const qb = this.em
      .createQueryBuilder(Order, 'o')
      .leftJoinAndSelect('o.items', 'items')
      .leftJoinAndSelect('o.payment', 'payment')
      .leftJoinAndSelect('o.shipments', 'shipments')
      .orderBy('o.created_at', 'DESC');

    if (query.archived) {
      qb.andWhere('o.archived_at IS NOT NULL');
    } else {
      qb.andWhere('o.archived_at IS NULL');
    }

    if (query.status) {
      qb.andWhere('o.status = :status', { status: query.status });
    }

    if (query.q?.trim()) {
      const q = `%${query.q.trim()}%`;
      qb.andWhere(
        `(
          o.order_number ILIKE :q OR
          o.customer_email ILIKE :q OR
          o.customer_name ILIKE :q OR
          o.customer_phone ILIKE :q OR
          COALESCE(o.notes, '') ILIKE :q
        )`,
        { q },
      );
    }

    const [items, total] = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    return paginateResult(items, total, page, limit);
  }

  /**
   * Admin “sipariş sil” → arşivle. Kayıt, ödeme, fatura ve muhasebe verisi korunur;
   * sipariş yalnızca admin listesinden gizlenir.
   * Ödemesi alınmış / hazırlanan / kargodaki siparişler önce iptal edilmeli.
   * Ödeme bekleyen sipariş iptal edilir ve düşülen stok geri eklenir.
   */
  async archiveOrder(
    id: string,
    adminUserId: string,
    reason?: string,
  ): Promise<Order> {
    const order = await this.findById(id);
    if (order.archivedAt) {
      throw new BadRequestException('Sipariş zaten silinmiş (arşivde)');
    }

    const blocked: OrderStatus[] = [
      OrderStatus.PAID,
      OrderStatus.PROCESSING,
      OrderStatus.SHIPPED,
    ];
    if (blocked.includes(order.status)) {
      throw new BadRequestException(
        'Ödemesi alınmış veya süreci devam eden sipariş silinemez. Önce iptal edin (gerekirse iade yapın), sonra silin.',
      );
    }

    const openRequest = await this.em.findOne(ReturnRequest, {
      where: { orderId: id, status: ReturnRequestStatus.REQUESTED },
    });
    if (openRequest) {
      throw new BadRequestException(
        'Bu siparişin bekleyen bir iade/iptal talebi var. Önce talebi sonuçlandırın.',
      );
    }

    if (order.status === OrderStatus.PENDING_PAYMENT) {
      const previous = order.status;
      order.status = OrderStatus.CANCELLED;
      await this.em.save(order);
      try {
        await this.inventory.maybeRestoreOnStatusChange(
          order.id,
          previous,
          OrderStatus.CANCELLED,
        );
      } catch (err) {
        this.logger.warn(
          `Stock restore on archive failed for ${order.id}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }

    order.archivedAt = new Date();
    order.archivedById = adminUserId;
    order.archiveReason = reason?.trim() || null;
    await this.em.save(order);
    this.logger.log(
      `Sipariş arşivlendi: ${order.orderNumber} (admin ${adminUserId})`,
    );
    return this.findById(id);
  }

  /**
   * İptal/iade edilmiş siparişe sonradan gelen PayTR ödemesini tamamen iade et.
   * Sipariş durumu değişmez; ödeme “iade edildi” olarak işaretlenir.
   */
  async refundLatePayment(id: string, adminUserId: string): Promise<Order> {
    const order = await this.findById(id);
    const payment = order.payment;
    if (
      order.status !== OrderStatus.CANCELLED &&
      order.status !== OrderStatus.REFUNDED
    ) {
      throw new BadRequestException(
        'Bu işlem yalnızca iptal/iade edilmiş siparişlerde kullanılabilir',
      );
    }
    if (
      !payment ||
      payment.provider !== 'paytr' ||
      payment.status !== PaymentStatus.SUCCESS ||
      !payment.conversationId
    ) {
      throw new BadRequestException('İade edilecek PayTR ödemesi bulunamadı');
    }
    const amount = Number(payment.amount || order.total);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Geçersiz ödeme tutarı');
    }

    let refundResult: Awaited<ReturnType<typeof this.paytr.refund>>;
    try {
      refundResult = await this.paytr.refund({
        merchantOid: payment.conversationId,
        returnAmount: amount.toFixed(2),
        referenceNo: `LP-${order.id.slice(0, 8)}`,
      });
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error
          ? `Ödeme iadesi başarısız: ${err.message}`
          : 'Ödeme iadesi başarısız',
      );
    }

    payment.status = PaymentStatus.REFUNDED;
    payment.rawResponse = {
      ...(payment.rawResponse || {}),
      latePaymentOnClosedOrder: true,
      latePaymentRefund: refundResult,
      latePaymentRefundedBy: adminUserId,
      latePaymentRefundedAt: new Date().toISOString(),
    };
    await this.em.save(payment);
    this.logger.log(
      `Geç ödeme iade edildi: ${order.orderNumber} ${amount.toFixed(2)} (admin ${adminUserId})`,
    );
    return this.findById(id);
  }

  async unarchiveOrder(id: string): Promise<Order> {
    const order = await this.findById(id);
    if (!order.archivedAt) {
      throw new BadRequestException('Sipariş arşivde değil');
    }
    order.archivedAt = null;
    order.archivedById = null;
    order.archiveReason = null;
    await this.em.save(order);
    return this.findById(id);
  }

  /**
   * Ödeme başarı sayfası → GA4 / Google Ads `purchase` verisi.
   * İmzalı token ile misafir siparişlerde de çalışır; kişisel veri döndürmez.
   * `conversion` yalnızca ödemesi onaylı (PayTR) veya kapıda ödeme / havale
   * ile alınmış, iptal/iade edilmemiş siparişlerde true olur.
   */
  async getPurchaseAnalytics(id: string, token: string | undefined) {
    if (!verifyOrderAnalyticsToken(this.config, id, token)) {
      throw new ForbiddenException('Geçersiz sipariş anahtarı');
    }
    const order = await this.em.findOne(Order, {
      where: { id },
      relations: { items: { product: true, variant: true }, payment: true },
    });
    if (!order) throw new NotFoundException('Sipariş bulunamadı');

    const provider = order.payment?.provider || null;
    const offline = provider === 'cod' || provider === 'bank_transfer';
    const paidStatuses: OrderStatus[] = [
      OrderStatus.PAID,
      OrderStatus.PROCESSING,
      OrderStatus.SHIPPED,
      OrderStatus.DELIVERED,
    ];
    const cancelled =
      order.status === OrderStatus.CANCELLED ||
      order.status === OrderStatus.REFUNDED;
    const conversion =
      !cancelled &&
      (paidStatuses.includes(order.status) ||
        order.payment?.status === PaymentStatus.SUCCESS ||
        offline);

    const num = (v: unknown) => Math.round(Number(v || 0) * 100) / 100;
    return {
      status: order.status,
      conversion,
      payment_type: provider,
      transaction_id: order.orderNumber,
      currency: order.currency || 'TRY',
      value: num(order.total),
      shipping: num(order.shippingFee),
      tax: num(order.taxAmount),
      coupon: order.couponCode || undefined,
      items: (order.items || []).map((it) => {
        const slug = it.product?.slug || it.productId || 'urun';
        const itemId = it.variant
          ? it.variant.sku?.trim() || `${slug}-${it.variant.id}`
          : slug;
        return {
          item_id: itemId,
          item_name: it.productName,
          item_brand: 'Herbalife',
          item_variant: it.variantLabel || undefined,
          price: num(it.unitPrice),
          quantity: Number(it.quantity) || 1,
        };
      }),
    };
  }

  async findById(
    id: string,
    options?: { staffExtras?: boolean },
  ): Promise<Order> {
    const order = await this.em.findOne(Order, {
      where: { id },
      relations: {
        items: { product: true },
        payment: true,
        shipments: true,
      },
    });
    if (!order) {
      throw new NotFoundException('Sipariş bulunamadı');
    }
    this.applyComputedTax(order);
    if (options?.staffExtras) {
      await this.attachPaymentSettlement(order);
    }
    return order;
  }

  async lookupGuest(dto: GuestOrderLookupDto) {
    const order = await this.em.findOne(Order, {
      where: {
        orderNumber: dto.orderNumber,
        customerEmail: dto.email,
      },
      relations: { items: { product: true }, shipments: true },
    });
    if (!order) {
      throw new NotFoundException('Sipariş bulunamadı');
    }
    this.applyComputedTax(order);

    const ship = order.shippingAddress || {};
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      createdAt: order.createdAt,
      customerName: order.customerName,
      shippingCity: ship.city || null,
      shippingDistrict: ship.district || null,
      subtotal: order.subtotal,
      shippingFee: order.shippingFee,
      discountAmount: order.discountAmount,
      taxAmount: order.taxAmount,
      total: order.total,
      currency: order.currency,
      shippingProvider: order.shippingProvider,
      items: (order.items || []).map((item) => ({
        id: item.id,
        productName: item.productName,
        variantLabel: item.variantLabel,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        vatRate: item.vatRate ?? item.product?.vatRate ?? null,
        lineTotal: item.lineTotal,
      })),
      shipments: (order.shipments || []).map((s) => ({
        id: s.id,
        provider: s.provider,
        status: s.status,
        trackingNumber: s.trackingNumber,
        trackingUrl: s.trackingUrl,
      })),
    };
  }

  async updateStatus(id: string, dto: UpdateOrderStatusDto): Promise<Order> {
    const order = await this.findById(id);
    if (!Object.values(OrderStatus).includes(dto.status)) {
      throw new BadRequestException('Geçersiz sipariş durumu');
    }
    const previous = order.status;
    order.status = dto.status;
    if (
      dto.status === OrderStatus.DELIVERED &&
      previous !== OrderStatus.DELIVERED
    ) {
      order.deliveredAt = new Date();
    }
    const saved = await this.em.save(order);

    // Havale/EFT: admin PAID yapınca, kapıda ödeme: teslim edilince ödeme tahsil edilmiş sayılır.
    const offlineProvider = order.payment?.provider;
    if (
      order.payment &&
      order.payment.status === PaymentStatus.PENDING &&
      ((offlineProvider === 'bank_transfer' &&
        (dto.status === OrderStatus.PAID ||
          dto.status === OrderStatus.DELIVERED)) ||
        (offlineProvider === 'cod' && dto.status === OrderStatus.DELIVERED))
    ) {
      order.payment.status = PaymentStatus.SUCCESS;
      await this.em.save(order.payment);
    }

    if (previous !== dto.status) {
      try {
        await this.inventory.maybeRestoreOnStatusChange(
          saved.id,
          previous,
          dto.status,
        );
      } catch (err) {
        this.logger.warn(
          `Stock restore on status change failed for ${saved.id}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }

      if (
        dto.status === OrderStatus.SHIPPED ||
        dto.status === OrderStatus.DELIVERED
      ) {
        try {
          const fulfill = await this.marketplace.notifyFulfillment(
            saved.id,
            dto.status,
          );
          if (!fulfill.skipped && !fulfill.ok) {
            this.logger.warn(
              `Marketplace fulfill for ${saved.id}: ${fulfill.message || 'failed'}`,
            );
          }
        } catch (err) {
          this.logger.warn(
            `Marketplace fulfill notify failed for ${saved.id}: ${
              err instanceof Error ? err.message : String(err)
            }`,
          );
        }
      }

      const template =
        dto.status === OrderStatus.PAID ? 'order_paid' : 'order_status';
      await this.notifications.enqueueOrderStatus(
        saved.id,
        template,
        ['email', 'whatsapp'],
        {
          status: dto.status,
        },
      );
    }

    return saved;
  }

  async createReturnRequest(
    orderId: string,
    userId: string,
    dto: CreateReturnRequestDto,
  ): Promise<ReturnRequest> {
    const order = await this.findById(orderId);
    if (order.userId !== userId) {
      throw new ForbiddenException('Bu siparişe erişim yok');
    }

    const open = await this.em.findOne(ReturnRequest, {
      where: {
        orderId,
        status: ReturnRequestStatus.REQUESTED,
      },
    });
    if (open) {
      throw new BadRequestException('Bu sipariş için açık bir talep zaten var');
    }

    this.assertReturnEligible(order, dto.type);

    const request = this.em.create(ReturnRequest, {
      orderId,
      userId,
      type: dto.type,
      status: ReturnRequestStatus.REQUESTED,
      reason: dto.reason.trim(),
      adminNote: null,
      reviewedAt: null,
      reviewedById: null,
    });
    const saved = await this.em.save(request);

    await this.notifications.enqueueOrderStatus(
      orderId,
      'return_requested',
      ['email'],
      {
        returnType: dto.type,
      },
    );

    return saved;
  }

  async listReturnRequestsForOrder(
    orderId: string,
    userId: string,
    isAdmin: boolean,
  ): Promise<ReturnRequest[]> {
    const order = await this.findById(orderId);
    if (!isAdmin && order.userId !== userId) {
      throw new ForbiddenException('Bu siparişe erişim yok');
    }
    return this.em.find(ReturnRequest, {
      where: { orderId },
      order: { createdAt: 'DESC' },
    });
  }

  async listReturnRequestsAdmin(status?: string): Promise<ReturnRequest[]> {
    const qb = this.em
      .createQueryBuilder(ReturnRequest, 'r')
      .leftJoinAndSelect('r.order', 'order')
      .orderBy('r.created_at', 'DESC')
      .take(100);

    if (
      status &&
      Object.values(ReturnRequestStatus).includes(status as ReturnRequestStatus)
    ) {
      qb.andWhere('r.status = :status', { status });
    }

    return qb.getMany();
  }

  async reviewReturnRequest(
    requestId: string,
    adminUserId: string,
    dto: ReviewReturnRequestDto,
  ): Promise<ReturnRequest> {
    if (
      dto.status !== ReturnRequestStatus.APPROVED &&
      dto.status !== ReturnRequestStatus.REJECTED
    ) {
      throw new BadRequestException('Sadece onay veya red verilebilir');
    }

    const request = await this.em.findOne(ReturnRequest, {
      where: { id: requestId },
      relations: { order: true },
    });
    if (!request) {
      throw new NotFoundException('İade talebi bulunamadı');
    }
    if (request.status !== ReturnRequestStatus.REQUESTED) {
      throw new BadRequestException('Bu talep zaten incelenmiş');
    }

    // Kargo kesintisi iade tutarını sıfırlıyorsa talebi hiç değiştirmeden reddet
    if (
      dto.status === ReturnRequestStatus.APPROVED &&
      dto.shippingDeduction != null &&
      Number(dto.shippingDeduction) > 0 &&
      request.order
    ) {
      const base =
        dto.refundAmount != null && Number.isFinite(dto.refundAmount)
          ? Number(dto.refundAmount)
          : Number(request.order.total);
      if (this.round2(base - Number(dto.shippingDeduction)) <= 0) {
        throw new BadRequestException(
          'Kargo kesintisi iade tutarından büyük veya eşit olamaz',
        );
      }
    }

    request.status = dto.status;
    request.adminNote = dto.adminNote?.trim() || null;
    request.reviewedAt = new Date();
    request.reviewedById = adminUserId;
    let saved = await this.em.save(request);

    if (dto.status === ReturnRequestStatus.APPROVED) {
      const order = await this.findById(request.orderId);
      const shippingDeduction =
        dto.shippingDeduction != null && Number.isFinite(dto.shippingDeduction)
          ? this.round2(Math.max(0, Number(dto.shippingDeduction)))
          : 0;
      const previous = order.status;
      const targetStatus =
        request.type === ReturnRequestType.CANCEL
          ? OrderStatus.CANCELLED
          : OrderStatus.REFUNDED;

      // PayTR iadesi (ödeme alınmışsa)
      if (
        order.payment?.provider === 'paytr' &&
        order.payment.conversationId &&
        order.payment.status === PaymentStatus.SUCCESS
      ) {
        const paidAmount = Number(order.payment.amount || order.total);
        let grossNum =
          dto.refundAmount != null && Number.isFinite(dto.refundAmount)
            ? Number(dto.refundAmount)
            : paidAmount;
        if (grossNum > paidAmount) {
          grossNum = paidAmount;
        }
        const refundNum = this.round2(grossNum - shippingDeduction);
        if (refundNum <= 0) {
          throw new BadRequestException(
            shippingDeduction > 0
              ? 'Kargo kesintisinden sonra iade tutarı 0’dan büyük olmalı'
              : 'İade tutarı 0’dan büyük olmalı',
          );
        }
        const refundAmountStr = refundNum.toFixed(2);
        saved.refundAmount = refundAmountStr;
        saved.shippingDeduction =
          shippingDeduction > 0 ? shippingDeduction.toFixed(2) : null;
        saved = await this.em.save(saved);

        try {
          const refundResult = await this.paytr.refund({
            merchantOid: order.payment.conversationId,
            returnAmount: refundAmountStr,
            referenceNo: `RR-${request.id.slice(0, 8)}`,
          });
          if (refundNum >= paidAmount - 0.009) {
            order.payment.status = PaymentStatus.REFUNDED;
          }
          order.payment.rawResponse = {
            ...(order.payment.rawResponse || {}),
            refund: refundResult,
            refundAmount: refundAmountStr,
          };
          await this.em.save(order.payment);
        } catch (err) {
          this.logger.error(
            `PayTR refund failed for order ${order.id}: ${
              err instanceof Error ? err.message : String(err)
            }`,
          );
          throw new BadRequestException(
            err instanceof Error
              ? `Ödeme iadesi başarısız: ${err.message}`
              : 'Ödeme iadesi başarısız',
          );
        }
      } else if (
        (dto.refundAmount != null && Number.isFinite(dto.refundAmount)) ||
        shippingDeduction > 0
      ) {
        // Kapıda ödeme / havale: iade manuel yapılır, tutar kayıt için tutulur
        const grossNum =
          dto.refundAmount != null && Number.isFinite(dto.refundAmount)
            ? Number(dto.refundAmount)
            : Number(order.total);
        const refundNum = this.round2(grossNum - shippingDeduction);
        if (refundNum <= 0) {
          throw new BadRequestException(
            'Kargo kesintisinden sonra iade tutarı 0’dan büyük olmalı',
          );
        }
        saved.refundAmount = refundNum.toFixed(2);
        saved.shippingDeduction =
          shippingDeduction > 0 ? shippingDeduction.toFixed(2) : null;
        saved = await this.em.save(saved);
      }

      order.status = targetStatus;
      await this.em.save(order);

      try {
        await this.inventory.maybeRestoreOnStatusChange(
          order.id,
          previous,
          targetStatus,
        );
      } catch (err) {
        this.logger.warn(
          `Stock restore on return approve failed for ${order.id}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }

      saved.status = ReturnRequestStatus.COMPLETED;
      saved = await this.em.save(saved);

      await this.notifications.enqueueOrderStatus(
        request.orderId,
        'return_approved',
        ['email'],
        {
          status: targetStatus,
          ...(saved.refundAmount ? { refundAmount: saved.refundAmount } : {}),
          ...(saved.shippingDeduction
            ? { shippingDeduction: saved.shippingDeduction }
            : {}),
        },
      );
    } else {
      await this.notifications.enqueueOrderStatus(
        request.orderId,
        'return_rejected',
        ['email'],
      );
    }

    return saved;
  }

  private round2(n: number): number {
    return Math.round(n * 100) / 100;
  }

  private assertReturnEligible(order: Order, type: ReturnRequestType): void {
    if (
      order.status === OrderStatus.CANCELLED ||
      order.status === OrderStatus.REFUNDED ||
      order.status === OrderStatus.PENDING_PAYMENT
    ) {
      throw new BadRequestException(
        'Bu sipariş durumunda iptal/iade talebi açılamaz',
      );
    }

    if (type === ReturnRequestType.CANCEL) {
      if (
        order.status !== OrderStatus.PAID &&
        order.status !== OrderStatus.PROCESSING
      ) {
        throw new BadRequestException(
          'İptal yalnızca kargoya verilmeden önce mümkündür; teslim sonrası için iade seçin',
        );
      }
      return;
    }

    if (
      order.status !== OrderStatus.SHIPPED &&
      order.status !== OrderStatus.DELIVERED
    ) {
      throw new BadRequestException(
        'İade talebi yalnızca kargoya verilen veya teslim edilen siparişler için açılabilir',
      );
    }

    const anchor =
      order.deliveredAt ||
      (order.status === OrderStatus.DELIVERED
        ? order.updatedAt
        : order.createdAt);
    const deadline =
      new Date(anchor).getTime() + RETURN_WINDOW_DAYS * 24 * 60 * 60 * 1000;
    if (Date.now() > deadline) {
      throw new BadRequestException(
        `Cayma süresi (${RETURN_WINDOW_DAYS} gün) dolmuş görünüyor`,
      );
    }
  }

  private async generateOrderNumber(): Promise<string> {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const prefix = `HBL-${y}${m}${d}-`;

    const latest = await this.em
      .createQueryBuilder(Order, 'o')
      .where('o.order_number LIKE :prefix', { prefix: `${prefix}%` })
      .orderBy('o.order_number', 'DESC')
      .getOne();

    let seq = 1;
    if (latest?.orderNumber) {
      const part = latest.orderNumber.split('-').pop();
      const n = parseInt(part || '0', 10);
      if (!Number.isNaN(n)) seq = n + 1;
    }
    return `${prefix}${String(seq).padStart(4, '0')}`;
  }

  private async shippingPolicyFromSite(): Promise<{ freeOver: number }> {
    const envFree = this.config.get<number>('shipping.freeOver') || 0;
    const row = await this.em.findOne(SiteSetting, {
      where: { key: 'shipping' },
    });
    const val = (row?.value || {}) as {
      freeShippingOver?: number | string;
    };
    const freeRaw = val.freeShippingOver;
    const freeOver =
      freeRaw != null && String(freeRaw).trim()
        ? Number(freeRaw)
        : envFree;
    return {
      freeOver: Number.isFinite(freeOver) ? freeOver : envFree,
    };
  }

  /** Sepet kargo: ürün shippingFee’lerinin en yükseği (tek paket) */
  private cartProductShippingFee(items: CartItem[]): number {
    let max = 0;
    for (const item of items) {
      const fee = Number(item.product?.shippingFee ?? 0);
      if (Number.isFinite(fee) && fee > max) max = fee;
    }
    return Math.max(0, max);
  }

  private async resolveShippingFee(
    providerCode: string | undefined | null,
    subtotal: number,
    items: CartItem[],
  ): Promise<number> {
    if (isStorePickup(providerCode)) {
      return 0;
    }

    const { freeOver } = await this.shippingPolicyFromSite();
    if (freeOver > 0 && subtotal >= freeOver) {
      return 0;
    }
    return this.cartProductShippingFee(items);
  }

  private async buildStorePickupAddress(
    dto: CreateOrderDto,
  ): Promise<AddressPayloadDto> {
    if (dto.shippingAddress?.addressLine?.trim()) {
      return {
        ...dto.shippingAddress,
        fullName: dto.shippingAddress.fullName || dto.customerName,
        phone: dto.shippingAddress.phone || dto.customerPhone,
      };
    }

    const row = await this.em.findOne(SiteSetting, {
      where: { key: 'contact' },
    });
    const contact = (row?.value || {}) as Record<string, string>;
    const location = (contact.locationLabel || 'Torbalı / İzmir').trim();
    let district = 'Torbalı';
    let city = 'İzmir';
    if (location.includes('/')) {
      const [d, c] = location.split('/').map((s) => s.trim());
      if (d) district = d;
      if (c) city = c;
    }

    return {
      fullName: dto.customerName,
      phone: dto.customerPhone,
      city,
      district,
      neighborhood: 'Mağaza teslimi',
      addressLine:
        contact.address?.trim() ||
        'AYRANCILAR MAHALLESİ DEĞİRMEN CAD. NO:55A AYRANCILAR, Torbalı/İzmir',
      postalCode: '35870',
    };
  }

  /**
   * Ödeme yöntemine göre ek ücret — panel: Site ayarları → Ödeme.
   * Kapıda ödeme: codFeeEnabled + codFees (TRY varsayılan 75)
   * Kredi kartı (PayTR): cardFeeEnabled + cardFees (TRY varsayılan 100)
   * Havale/EFT: ücretsiz
   */
  private async resolvePaymentFee(
    provider: PaymentMethod,
    currency: string,
  ): Promise<number> {
    if (provider !== 'cod' && provider !== 'paytr') return 0;
    const row = await this.em.findOne(SiteSetting, {
      where: { key: 'payment' },
    });
    const val = (row?.value || {}) as {
      codFeeEnabled?: boolean;
      codFees?: Partial<Record<string, number | string>>;
      codFee?: number | string;
      cardFeeEnabled?: boolean;
      cardFees?: Partial<Record<string, number | string>>;
      cardFee?: number | string;
    };
    const isCod = provider === 'cod';
    if ((isCod ? val.codFeeEnabled : val.cardFeeEnabled) === false) return 0;
    const map = isCod ? val.codFees : val.cardFees;
    const legacy = isCod ? val.codFee : val.cardFee;
    const code = (currency || 'TRY').toUpperCase();
    const fromMap = map?.[code];
    const raw =
      fromMap != null && String(fromMap).trim() !== ''
        ? fromMap
        : code === 'TRY'
          ? (legacy ?? (isCod ? 75 : 100))
          : 0;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  private calculateTotals(
    items: CartItem[],
    subtotal: number,
    discountAmount: number,
    shippingFee: number,
    paymentFee = 0,
  ) {
    const fallback = this.config.get<number>('tax.ratePercent') ?? 20;
    const included = this.config.get<boolean>('tax.included') !== false;
    return calculateOrderTax({
      items: items.map((item) => ({
        unitPrice: item.unitPrice,
        quantity: item.quantity,
        vatRate: item.vatRate ?? item.product?.vatRate,
      })),
      subtotal,
      discountAmount,
      shippingFee,
      paymentFee,
      fallbackRatePercent: fallback,
      taxIncluded: included,
    });
  }

  /** Eski siparişlerde boş kalan kalem KDV’sini üründen doldur (yanıt için) */
  private hydrateItemVatRates(order: Order): void {
    for (const item of order.items || []) {
      if (item.vatRate != null && String(item.vatRate).trim() !== '') continue;
      if (item.product?.vatRate != null && String(item.product.vatRate).trim() !== '') {
        item.vatRate = String(item.product.vatRate);
      }
    }
  }

  /** Mevcut siparişlerde gösterim — DB’deki yanlış %20 KDV’yi düzeltir */
  private applyComputedTax(order: Order): void {
    if (!order.items?.length) return;
    this.hydrateItemVatRates(order);
    const fallback = this.config.get<number>('tax.ratePercent') ?? 20;
    const included = this.config.get<boolean>('tax.included') !== false;
    const { taxAmount } = calculateOrderTax({
      items: order.items.map((item) => ({
        unitPrice: item.unitPrice,
        quantity: item.quantity,
        vatRate: item.vatRate ?? item.product?.vatRate,
      })),
      subtotal: parseMoney(order.subtotal),
      discountAmount: parseMoney(order.discountAmount),
      shippingFee: parseMoney(order.shippingFee),
      paymentFee: parseMoney(order.paymentFee ?? 0),
      fallbackRatePercent: fallback,
      taxIncluded: included,
    });
    order.taxAmount = taxAmount.toFixed(2);
  }

  /** PayTR ödemelerinde panel komisyon oranına göre hesaba geçecek tutar. */
  private async attachPaymentSettlement(order: Order): Promise<void> {
    if (order.payment?.provider !== 'paytr') return;
    if (order.payment.status !== PaymentStatus.SUCCESS) return;

    const settings = await this.em.findOne(AccountingSettings, { where: {} });
    const rate = parseMoney(settings?.paytrCommissionRatePercent ?? '2.19');
    const gross = parseMoney(order.payment.amount || order.total);
    const settlement = calculatePaytrSettlement(gross, rate);
    (
      order as Order & { paymentSettlement?: PaytrSettlement }
    ).paymentSettlement = settlement;
  }
}

function normalizeOrderCurrency(raw?: string | null): string {
  const code = (raw || 'TRY').trim().toUpperCase();
  if (code === 'USD' || code === 'EUR' || code === 'GBP' || code === 'TRY') {
    return code;
  }
  return 'TRY';
}
