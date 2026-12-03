import { Injectable, Logger } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';
import { Order, OrderStatus } from '@entities/order.entity';
import { Payment, PaymentStatus } from '@entities/payment.entity';
import { NotificationsService } from '@modules/notifications/notifications.service';
import { InventoryService } from '@modules/catalog/inventory.service';
import { CartService } from '@modules/cart/cart.service';
import { CouponsService } from '@modules/coupons/coupons.service';
import { InvoicesService } from '@modules/accounting/invoices.service';

@Injectable()
export class PaymentFulfillmentService {
  private readonly logger = new Logger(PaymentFulfillmentService.name);

  constructor(
    @InjectEntityManager() private readonly em: EntityManager,
    private readonly notifications: NotificationsService,
    private readonly inventory: InventoryService,
    private readonly carts: CartService,
    private readonly coupons: CouponsService,
    private readonly invoices: InvoicesService,
  ) {}

  async applyResult(
    payment: Payment,
    success: boolean,
    raw: Record<string, unknown>,
    extras?: { paymentId?: string | null },
  ) {
    payment.status = success ? PaymentStatus.SUCCESS : PaymentStatus.FAILED;
    payment.rawResponse = raw;
    if (extras?.paymentId) {
      payment.paymentId = extras.paymentId;
    }
    await this.em.save(payment);

    const order =
      payment.order ||
      (await this.em.findOne(Order, { where: { id: payment.orderId } }));
    if (!order) {
      return {
        success,
        paymentStatus: payment.status,
        orderId: payment.orderId,
        orderNumber: null as string | null,
        orderStatus: undefined as OrderStatus | undefined,
      };
    }

    const previous = order.status;
    const closed =
      previous === OrderStatus.CANCELLED || previous === OrderStatus.REFUNDED;

    if (closed) {
      // İptal/iade edilmiş siparişe geç gelen ödeme: siparişi “Ödendi” yapma,
      // stok düşme / fiş / müşteri e-postası tetikleme. Admin’e bildir; para
      // admin panelinden tek tıkla iade edilir.
      if (success) {
        this.logger.warn(
          `Kapalı (${previous}) siparişe başarılı ödeme geldi: ${order.orderNumber} — iade gerekli`,
        );
        payment.rawResponse = {
          ...(payment.rawResponse || {}),
          latePaymentOnClosedOrder: true,
        };
        await this.em.save(payment);
        if (order.archivedAt) {
          // Silinen siparişte gözden kaçmasın
          order.archivedAt = null;
          order.archivedById = null;
          await this.em.save(order);
        }
        try {
          await this.notifications.notifyLatePaymentOnClosedOrder(order.id);
        } catch (err) {
          this.logger.error(
            `Geç ödeme bildirimi gönderilemedi (${order.orderNumber}): ${
              err instanceof Error ? err.message : String(err)
            }`,
          );
        }
      }
      return {
        success,
        paymentStatus: payment.status,
        orderId: order.id,
        orderNumber: order.orderNumber ?? null,
        orderStatus: order.status,
      };
    }

    order.status = success ? OrderStatus.PAID : OrderStatus.PENDING_PAYMENT;
    await this.em.save(order);

    if (success && previous !== OrderStatus.PAID) {
      await this.inventory.decrementForPaidOrder(order.id);
      await this.coupons.confirmRedemptionForPaidOrder(order.id);
      await this.carts.clearCartById(order.sourceCartId);
      await this.notifications.enqueueOrderStatus(
        order.id,
        'order_paid',
        ['email', 'whatsapp'],
        {
          status: OrderStatus.PAID,
        },
      );
      await this.notifications.enqueueOrderOpsAlert(order.id, 'paid');
      try {
        await this.invoices.fromOrder(order.id);
      } catch (err) {
        this.logger.warn(
          `Sipariş ${order.orderNumber} için otomatik fiş oluşturulamadı: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }

    return {
      success,
      paymentStatus: payment.status,
      orderId: order.id,
      orderNumber: order.orderNumber ?? null,
      orderStatus: order.status,
    };
  }
}
