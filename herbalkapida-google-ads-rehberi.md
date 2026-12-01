# Herbal Kapıda – Google Reklam ve Arama Kurulumu

Hazırlanma tarihi: 1 Aralık 2026
Hesap: info@herbalkapida.com

| Hizmet | Hesap |
|---|---|
| Google Ads | 874-394-3468 (Herbalkapıda) |
| Merchant Center | 5902034820 (Herbal Kapıda) |
| Search Console | herbalkapida.com (alan adı mülkü) |
| Google Analytics 4 | G-562417195 |
| Site Google Ads etiketi | AW-18542481174 |

---

## 1. Şu ana kadar yapılanlar

### 1.1 Dönüşüm takibi (en kritik düzeltme)
- **Sorun:** Sitede yüklü Google Ads ID'si (AW-5902034820) aslında Merchant Center hesap numarasıydı. Bu yüzden siteden gelen hiçbir dönüşüm Ads hesabına ulaşmıyordu. Performance Max kampanyası yaklaşık ₺17.600 harcamış ve sadece 4 telefon araması görmüştü.
- **Düzeltme:** Admin panelinde (Site Ayarları → Kargo & analitik) Ads ID **AW-18542481174** yapıldı.
- **Yeni dönüşüm:** "WhatsApp tıklaması" (Kişi kategorisi, birincil). Etiketi `tix9CPeemMMdEJae34lF` panele girildi. Sitedeki tüm WhatsApp tıklamaları artık Ads'e dönüşüm olarak gidiyor.
- **Satın alma:** GA4'teki `purchase` olayı Ads'e aktarılıyor. Son 28 günde sitede tamamlanmış ödeme olmadığı için henüz veri yok.
- **Sepete ekleme:** Bu dönüşüm "hatalı yapılandırılmış" durumda. Kampanyaların hedeflerinden çıkarıldı.

### 1.2 Arama kampanyası: "Arama - Herbalife & Kilo Alma"
- **Ağ:** Sadece Google Arama. Arama ortakları ve Görüntülü Reklam Ağı kapalı.
- **Konum:** Türkiye, sadece Türkiye'de bulunan kişiler.
- **Bütçe:** ₺1.000/gün.
- **Teklif:** Hedef gösterim payı. Hedef, aramaların %80'inde sonuç sayfasının üst kısmında görünmek; tıklama başına en fazla ₺20.
- **Hedefler:** Satın alma, WhatsApp (Kişi), telefon araması.
- **AI Max, metin özelleştirme ve nihai URL genişletme:** Kapalı. Google reklam metnini kendisi yazmıyor; sağlık iddiası riskine karşı metinler kontrolümüzde.
- **Reklam grupları (toplam 50 anahtar kelime):**
  - **Herbalife (32 kelime):** [herbalife], "herbalife ürünleri", "herbalife fiyat", "herbalife satın al", "herbalife shake", "herbalife formül 1 fiyat", "herbalife protein tozu", "herbalife aloe vera", "herbalife cr7 drive" gibi. Açılış sayfası: /tr/urunler
  - **Kilo Alma (18 kelime):** "kilo alma", "kilo almak için", "kilo alma seti", "kilo alma shake", "herbalife kilo alma", "sağlıklı kilo alma" gibi. Açılış sayfası: Kilo Alma Seti ürün sayfası.
- **Negatif kelimeler (27 adet):** nasıl, doğal yollarla, evde, yan etkileri, zararları, zararlı mı, şikayet, ekşi, sahte, üyelik, üye olmak, iş fırsatı, kazanç, mlm, saadet zinciri, iş ilanı, ilaç, hap, şurup, iştah açıcı, diyet listesi, tarif, bebek, çocuk, kedi, köpek, hayvan.
- **Reklam öğeleri:**
  - Her grupta 10 başlık ve 4 açıklama.
  - 4 site bağlantısı: Kilo Alma Seti, Avantajlı Setler, Kilo Kontrolü Ürünleri, WhatsApp Destek.
  - 4 açıklama metni: Kapıda Ödeme, Shaker Hediyeli Setler, WhatsApp Destek, Orijinal Ürün Garantisi.
  - Arama öğesi: 0541 489 42 43.
  - 5 ürün görseli (10 oran) ve Herbal Kapıda logosu.

### 1.3 Performance Max-1 kampanyası
- Merchant Center bağlandı; kampanya artık tüm ürün listesini kullanıyor. Bu bağlantı Google'da sonradan değiştirilemiyor.
- Hesap varsayılan hedefleri yerine kampanyaya özel hedefler seçildi: satın alma, WhatsApp, telefon araması.
- Bütçe değiştirilmedi: ₺1.233/gün.

### 1.4 Merchant Center (Google Alışveriş)
- Ürün kaynağı yalnızca Türkiye'yi hedefleyecek şekilde ayarlandı. Önceden 120'den fazla ülke seçiliydi ve Kore, para birimi ve kargo hataları buradan kaynaklanıyordu.
- Ürün dosyası Meta (Facebook) için hazırlanmış `meta-catalog.xml` yerine `https://herbalkapida.com/feed/google-merchant.xml` yapıldı.
- Takviye olmayan ürünlerin kategorisi düzeltildi. Bunun için hem Merchant Center'a özellik kuralları eklendi hem de site koduna yama uygulandı:
  - Kişisel Bakım → Health & Beauty > Personal Care
  - Atıştırmalık → Food > Snack Foods
  - İçecekler → Beverages
  - CR7 Drive → Sports & Energy Drinks
- Kurallar için "Gelişmiş veri kaynağı yönetimi" eklentisi açıldı. Bu eklenti sonradan kaldırılamıyor.
- **Bilinmesi gereken:** Google, Türkiye'de besin takviyelerinin Alışveriş reklamlarında tanıtımına izin vermiyor. Formül 1, Formül 2, Thermo Complete, Xtra-Cal, Herbalifeline gibi ürünler ve bunları içeren setler Alışveriş sonuçlarında **görünmeyecek**. Bu ürünler arama metin reklamlarıyla satılır.

### 1.5 Search Console ve SEO
- Site haritası (93 adres) gönderilmiş ve okunuyor; 925 sayfa dizinde.
- Dizine girmeyen sayfaların çoğu yönlendirmeler ve kaldırılmış eski yabancı dil ürün adresleri. Bunların 404 vermesi doğru davranış, müdahale edilmedi.
- 3 yeni blog yazısı yayınlandı ve dizine ekleme istendi:
  - /tr/blog/herbalife-ile-kilo-alma-rehberi
  - /tr/blog/orijinal-herbalife-urunleri-nereden-alinir
  - /tr/blog/herbalife-formul-1-aromalari

### 1.6 Kurulu kontroller
- **8 Aralık 2026:** Kampanya karşılaştırması, arama terimleri temizliği, ürün ve görsel onaylarının kontrolü.

---

## 2. Bundan sonra dikkat edilmesi gerekenler

### 2.1 Genel kurallar
1. **İlk 2 hafta büyük değişiklik yapmayın.** Yeni kampanyalar "öğrenme" dönemindedir. Bütçeyi, teklif stratejisini veya hedefleri sık değiştirmek öğrenmeyi sıfırlar.
2. **Değişiklikleri küçük adımlarla yapın.** Bütçeyi tek seferde en fazla %20–30 artırın ya da azaltın. Her değişiklikten sonra en az 5–7 gün bekleyin.
3. **Kararı "tıklama"ya göre değil "dönüşüm"e göre verin.** Asıl ölçüler: WhatsApp tıklaması, satın alma, telefon araması ve **dönüşüm başı maliyet**.
4. **Kendi reklamınızı Google'da aramayın.** Gösterim istatistikleri bozulur ve Google reklamı size göstermeyi bırakabilir. Bunun yerine **Araçlar → Reklam önizleme ve teşhis** aracını kullanın.

### 2.2 Bütçe
- Günlük bütçe ortalamadır. Google bazı günler bütçenin 2 katına kadar harcayabilir, ama aylık toplam "günlük bütçe × 30,4"ü geçmez.
- Şu an iki kampanya aynı aramalarda yarışabiliyor: Arama ₺1.000/gün ve Performance Max ₺1.233/gün. 7–10 gün sonra hangisinin **dönüşüm başı maliyeti daha düşükse** bütçeyi ona kaydırın.
- Arama kampanyasında "bütçe nedeniyle kaybedilen gösterim payı" yüksekse ve dönüşümler kârlıysa bütçeyi artırın.
- Yedek ödeme yöntemi ekleyin. Ana kart reddedilirse reklamlar durur.

### 2.3 Teklif stratejisi
- Şu anki strateji "Hedef gösterim payı – sayfanın üst kısmı, %80, en fazla ₺20". Amacı "herbalife" aramalarında üstte görünmek.
- **₺20 tavanı:** Rakipler (herbalurunler.com, Hepsiburada, herbalturkey.com) bu aramalarda yarışıyor. "Üst kısım gösterim payı" %80'in çok altında kalırsa tavanı kademeli olarak ₺25–30'a çıkarın.
- **Dönüşüm sayısı arttıkça strateji değişebilir.** Kampanya 30 günde yaklaşık 30 veya daha fazla dönüşüm topladığında "Dönüşümleri en üst düzeye çıkar" stratejisine, daha sonra "Hedef EBM" stratejisine geçmek satışı artırır. Gösterim payı stratejisi görünürlüğü, dönüşüm stratejisi satışı önceler.

### 2.4 Anahtar kelimeler
- **Eşleme türleri:**
  - `[herbalife]` köşeli parantez = tam eşleme (sadece o arama ve çok yakın varyasyonları).
  - `"herbalife fiyat"` tırnak = sıralı eşleme (bu ifadeyi içeren aramalar).
  - Tırnaksız = geniş eşleme. Kontrolü zordur, bütçeyi hızlı tüketir; şimdilik kullanmayın.
- **Her hafta Arama terimleri raporuna bakın** (Kampanya → Anahtar kelimeler → Arama terimleri). Alakasız aramaları **negatif anahtar kelime** olarak ekleyin. Örnekler: "herbalife iş fırsatı", "herbalife zararları", "herbalife bayilik nasıl alınır".
- Çok dönüşüm getiren arama terimlerini ayrıca anahtar kelime olarak ekleyin.
- 30 gün boyunca harcama yapıp hiç dönüşüm getirmeyen kelimeleri duraklatın; silmeyin.
- Kelimeyi doğru reklam grubuna ekleyin. Kilo alma ile ilgili kelimeler "Kilo Alma" grubuna, Herbalife ürün ve marka kelimeleri "Herbalife" grubuna.

### 2.5 Reklam metinleri ve politikalar (çok önemli)
- **Sağlık iddiası yazmayın:** "X kilo aldırır", "garantili", "zayıflatır", "hastalığa iyi gelir", "%100 sonuç" gibi ifadeler reklamın reddedilmesine ve hesap sorunlarına yol açar. Türkiye'de takviye edici gıda reklamlarında da yasal kısıtlar vardır.
- **"En iyi", "1 numara" gibi üstünlük ifadeleri** kanıt olmadan kullanılamaz.
- **Herbalife marka adı:** Anahtar kelime olarak kullanmak serbesttir. Marka sahibi reklam metninde kullanılmasına itiraz ederse bazı başlıklar "Sınırlı" olabilir; metinlerde marka adı geçmeyen başlıkların da bulunması bu yüzden önemli.
- Bir reklam veya öğe **"Onaylanmadı"** olursa sebebine bakın. Metni düzeltip yeniden kaydedin. Haksız olduğunu düşünüyorsanız "İtiraz et" seçeneğini kullanın.

### 2.6 Merchant Center
- **Takviyeleri başka kategoriye kaydırmayın.** Google'ı yanıltmak sayılır ve hesabın askıya alınmasına yol açabilir.
- Ürün fiyatı ve stok durumu sitedekiyle aynı olmalı. Ürün listesi her gün otomatik güncelleniyor; kampanya fiyatlarında sorun çıkarsa Merchant Center → Veri kaynakları → "Güncelle" ile elle yenileyin.
- "İlgilenilmesi gerekiyor" sekmesine ayda bir bakın.
- Ülke ayarını tekrar "Tüm ülkeler" yapmayın. Kargo ve para birimi hataları geri gelir.

### 2.7 Site tarafı
- **Admin → Site Ayarları → Kargo & analitik** bölümündeki Google Ads ID (AW-18542481174) ve WhatsApp etiketi **değiştirilmemeli**. Değişirse dönüşüm takibi yine kopar.
- Aynı GA4 veya Ads etiketini **Google Tag Manager'a ayrıca eklemeyin**; dönüşümler çift sayılır.
- Kampanya ya da indirim yaptığınızda reklamdaki ifadelerin (örneğin "Kapıda Ödeme", "Shaker Hediyeli") hâlâ doğru olduğundan emin olun.

### 2.8 SEO (organik sonuçlar)
- "herbalife" kelimesinde organik olarak ilk sıra gerçekçi değil. herbalife.com, Trendyol ve Hepsiburada çok güçlü siteler. Bu kelimede üstte çıkmanın yolu reklamdır.
- Daha uzun aramalarda ("herbalife kilo alma seti fiyat", "formül 1 vanilya" gibi) üst sıralara çıkmak mümkün. Bunun için:
  - Ayda 2–4 yeni blog yazısı yayınlayın (kullanım rehberleri, ürün karşılaştırmaları, sık sorulan sorular).
  - Yazılarda sağlık iddiası olmasın. Sonda "ilaç değildir, doktorunuza danışın" notu bulunsun.
  - Yeni yazıyı yayınladıktan sonra Search Console → URL Denetimi → "Dizine eklenmesini iste" adımını uygulayın.
  - Google işletme profilinde müşterilerden yorum isteyin.
- SEO sonuçları birkaç ay içinde görülür.

---

## 3. Haftalık ve aylık kontrol listesi

**Haftalık (10–15 dk)**
- [ ] Kampanyalar: harcama, dönüşüm sayısı, dönüşüm başı maliyet
- [ ] Arama terimleri: alakasız aramaları negatif kelime olarak ekle
- [ ] Onaylanmayan reklam veya öğe var mı?
- [ ] Arama kampanyasında üst kısım gösterim payı %80'e yakın mı?

**Aylık**
- [ ] İki kampanyanın performansını karşılaştır, bütçeyi iyi olana kaydır
- [ ] Dönüşüm getirmeyen anahtar kelimeleri duraklat
- [ ] Merchant Center "İlgilenilmesi gerekiyor" sekmesi
- [ ] Search Console: tıklama ve gösterim trendi, yeni hata var mı?
- [ ] 2–4 yeni blog yazısı
