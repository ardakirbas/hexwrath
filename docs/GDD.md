# Oyun Tasarım Dokümanı (GDD) — Çalışma Başlığı: *Mühür Kıran*

> **Durum:** Planlama / Konsept Kilitlendi (Kodlama başlamadı)  
> **Platform:** Mobil (Android / iOS) — **Yatay (Landscape)**  
> **Oyun Motoru:** **Unity (URP — Universal Render Pipeline)**

---

## 1. Oyun Özeti & Vizyon

* **Tür:** 3D, Birinci Şahıs (FP), Klasik Roguelite, **Aktif Ragdoll** Aksiyon
* **Tema:** Karanlık Fantastik — klasik büyüleri (*ateş, buz, yıldırım vb.*) içinde barındıran ama "asa sallayan büyücü" veya "düz kılıçlı savaşçı" klişesini kıran **fiziksel, ağır ve okült** bir güç sistemi.
* **Tempo & Hissiyat:** ***DOOM: The Dark Ages*** ağırlığı — kaçıp saklanan taktiksel oyun değil; yürüyerek ezen, tok darbeler indiren, ağır savunma/parry yapan ve ragdoll'ları odaya savuran tank gibi bir güç fantezisi.
* **Run Hedefi:** Derin & aşamalı klasik roguelite — ilk run'lar **55–65 dakika (6 Floor)**; ilerledikçe açılan derin katlar ve gerçek finalle **85–110 dakika (9–10 Floor)**; üstüne her zaman açık **Opsiyonel Döngü (Loop)** ile **2+ saatlik** absürt build kaosu. *(Mobilde rahatça parça parça oynanabilmesi için **her Room sonunda otomatik kayıt / Suspend & Resume** standarttır.)*

---

## 2. Sanat & Ses Yönü: "Karanlık Stilize"

Mobilde hem gerçekten kaliteli ve özgün duran hem de yüksek FPS (60 FPS hedef) sağlayan görsel yaklaşım:

* **Atmosfer:** Loş, sisli, ağır taş ve paslı bronz/demir ağırlıklı mimari; güçlü siluetler ve derin gölgeler.
* **Stilize Yüzeyler:** Gerçekçi çamur gibi dokular yerine el boyaması hissi veren temiz yüzeyler ve keskin ışık kırılmaları.
* **Yüksek Kontrastlı Rün Işıkları:** Karanlık arka plan üzerinde parlayan Öz renkleri (kehribar/kor, soluk turkuaz/kırağı, mor/boşluk, kan kırmızısı, altın/ışık).
* **Ses & Vuruş Hissi (Juice):**
  * Ağır darbelerde kısa süreli **hitstop (vuruş duraklaması)** ve tok ekran sarsıntısı.
  * Zıt duyusal kimlikler (ör. *Kıyamet Güllesi*nde gürleyen düşük frekanslı patlama vs. *Sessiz Mızrak*ta boğuklaşan sessizlik ve cam kırılması).

---

## 3. Kontrol & Hareket Sistemi (Landscape Mobil)

İki başparmakla *claw grip* gerektirmeden maksimum derinlik:

### Model 1 — "Çift El Sinerjisi"
| Ekran Tarafı | Kontrol | İşlev |
| :--- | :--- | :--- |
| **Sol Başparmak** | Sanal Joystick | Hareket |
| **Sol Başparmak (Üst)** | **Tek Tuş Hibrit (Savunma / Atılma)** | Dururken / geri giderken basılı tut → **Blok / Parry** (zamanlaması iyiyse saldırıyı yansıtır ve şok dalgasıyla ragdoll'ları savurur).<br>İleri yürürken dokun → **Ağır Atılma / Çarpışma (Bash)** (düşmanın içine girip devirmek için). |
| **Sağ Başparmak** | **El 1 (Sol El Büyüsü)** | Dokun veya **basılı tutup sürükleyerek nişan al/at** (parmağı butondan çekmeden kamera döner). |
| **Sağ Başparmak** | **El 2 (Sağ El Büyüsü)** | Dokun veya **basılı tutup sürükleyerek nişan al/at** (ikinci bağımsız kombinasyon). |
| **Bağlamsal Tuş** | **Obje Kap / Fırlat** | Yalnızca atılabilir objenin yakınındayken / üstündeyken belirir. |

### Konfor Destekleri
* **Yumuşak Nişan Yardımı (Aim-Assist):** Özellikle melee formları ve ağır küreler için milimetrik ıskalamayı önler.
* **Opsiyonel Jiroskop (Gyro):** İnce nişan için ayarlardan açılıp kapatılabilir.

---

## 4. Aktif Ragdoll & Çevre Etkileşimi

Ragdoll yalnızca ölüm animasyonu değil, **savaşın çekirdek mekaniğidir**:

* **Canlı Fiziksel Tepki:** Ağır darbeler düşmanları animasyondan çıkarıp fiziksel olarak sağa/sola/geriye savurur.
* **Duvar & Sütun Çarptırma Hasarı:** Savrulan düşman duvarlara veya sütunlara çarptığında taş parçaları kopar ve **ekstra çarpma hasarı** alır.
* **Domino Etkisi:** Bir düşmanı diğerlerinin içine fırlatmak bowling gibi hepsini devirir.
* **Sersemleme & Kalkma:** Yere düşen düşmanlar kısa süre sersemlemiş halde kalır, kalkmaya çalışırken kombo fırsatı doğar.
* **Objeleri Kapma & Fırlatma:** Abartıya kaçmadan belirli arena objeleri (ağır taşlar, sütun parçaları, rün kapları vb.) tutulup düşmanların üzerine fırlatılabilir.

---

## 5. Büyü İnşa Sistemi: `[ÖZ] + [FORM] + [MÜHÜR]`

Oyuncu rastgele pasif istatistik eşyaları yerine, odalarda topladığı parçalarla **kendi büyülerini ve fiziksel araçlarını** kurar:

```text
[ ÖZ ]  +  [ FORM ]  +  [ MÜHÜR ]  =  Tek El Kombinasyonu
 (Güç)      (Şekil)      (Davranış)
```

### A. Formlar (Fiziksel Şekil — Menzilli & Melee)
* **Menzilli / Alan:** Ağır Küre (Gülle), İnce Mızrak, Şok Dalgası, Girdap/Küre, Zincir, Totem/Direk.
* **Melee / Ağır Yakın:** Şok Yumruğu / Ağır Eldiven, Yarma / Ruh Tırpanı, Yere Çakılan Çekiç Dalgası, Zincirli Gürz Savuruşu.

### B. Mühürler (Fizik & Davranış Kuralı)
* **Ağır Kütle:** Boyut büyür, hız azalır, savurma gücü ve duvar hasarı katlanır.
* **Çekim / Mıknatıs:** Etrafındaki ragdoll'ları tek noktaya vakumlar.
* **Sekme:** Duvarlardan ve düşmanlardan pinball gibi seker.
* **Gecikme (Yankı):** Saplanır, kısa süre titrer, sonra iki kat güçlü patlar.
* **Bölünme:** Çarpma anında 3 parçaya ayrılır.
* **Zincirleme:** Vurduğu düşmanı yakındaki diğer düşmanlara bağlar.

### C. Nadir Ek Katmanlar (Özel Odalar / Boss)
* **Eser (Relic):** Karakterde taşınan ve tüm kombinasyon kurallarını büken pasif güçler *(örn. "Duvara çarpan düşman şarapnel saçar")*.
* **Bedel (Lanet/Anlaşma):** Ağır risk-ödül anlaşmaları *(örn. "Can bedeliyle 2x boyut", ya da çok nadir "Daireyi Kır" anlaşması)*.

### D. Örnek Zıt Kombinasyonlar
| Büyü | Formül | Rol & Ragdoll Etkisi |
| :--- | :--- | :--- |
| **Kıyamet Güllesi** | `[Ateş]` + `[Ağır Küre]` + `[Ağır Kütle / Savurma]` | Sıcak, gürültülü, **iter**, odadaki düşmanları duvara yapıştırır. |
| **Sessiz Mızrak** | `[Buz]` + `[İnce Mızrak / Totem]` + `[Çekim & Gecikme]` | Soğuk, sessiz, **çeker**, düşmanları tek noktada dondurup kırar. |

---

## 6. 12'li Büyük Öz Dairesi & İstisna Çiftleri

Rastgele "çorba" build'ler yerine tutarlı karanlık fantastik arketipler ve yüksek tekrar oynanabilirlik sağlamak için saat kadranı düzeninde **12'li Öz Dairesi** kullanılır:

### Uyum Kuralları
1. **Komşu Kuralı:** Bir eldeki Öz ile diğer eldeki Öz **aynı** olabilir veya dairede **hemen yan yana (komşu)** olmalıdır. *(Örn. **Işık (12:00)** ve **Kan (06:00)** zıt kutuplardadır; normalde birlikte kullanılamazlar.)*
2. **İstisna Kuralı (Her Öz İçin Tam 1 Özel Çift):** Her Özün dairede komşu olmayan **yalnızca tek bir istisna eşi** vardır. Bu ikili birleştiğinde özel bir çarpışma reaksiyonu tetiklenir.

| Saat | Öz | Doğal Komşuları |
| :---: | :--- | :--- |
| **12:00** | **Işık (Kutsal)** | Zaman ↔ Ateş *(Kutsal Alev)* |
| **01:00** | **Ateş (Köz)** | Işık ↔ Kaya/Demir *(Magma / Kor Gülle)* |
| **02:00** | **Kaya / Demir (Kütle)** | Ateş ↔ Yıldırım *(Ağır Şok / Mıknatıs)* |
| **03:00** | **Yıldırım (Fırtına)** | Kaya ↔ Rüzgar *(Gök Gürültüsü)* |
| **04:00** | **Rüzgar (Kinetik)** | Yıldırım ↔ Su *(Kasırga / Sis)* |
| **05:00** | **Su (Tufan)** | Rüzgar ↔ Kan *(Kızıl Gelgit)* |
| **06:00** | **Kan (Lanet)** | Su ↔ Asit/Simya *(Vebalı Kan)* |
| **07:00** | **Asit / Simya (Zehir)** | Kan ↔ Kemik/Ruh *(Çürüme)* |
| **08:00** | **Kemik / Ruh (Ölüm)** | Asit ↔ Boşluk *(Kara Eter)* |
| **09:00** | **Boşluk (Gölge)** | Kemik ↔ Buz *(Sessiz Mızrak)* |
| **10:00** | **Buz (Kırağı)** | Boşluk ↔ Zaman *(Donmuş An)* |
| **11:00** | **Zaman (Yankı)** | Buz ↔ Işık *(Kadim Yargı)* |

### 6 Simetrik İstisna Çifti

```mermaid
flowchart LR
  A["Ateş (01:00)"] <-->|"Termal Şok"| B["Buz (10:00)"]
  C["Işık (12:00)"] <-->|"Tutulma / Eclipse"| D["Boşluk (09:00)"]
  E["Kan (06:00)"] <-->|"Zaman Kanaması"| F["Zaman (11:00)"]
  G["Kaya/Demir (02:00)"] <-->|"Deprem Akıntısı"| H["Su (05:00)"]
  I["Yıldırım (03:00)"] <-->|"Ruh Şoku / Diriltme"| J["Kemik/Ruh (08:00)"]
  K["Rüzgar (04:00)"] <-->|"Zehir Fırtınası"| L["Asit/Simya (07:00)"]
```

---

## 7. Floor & Room Yapısı (Klasik Roguelite)

* **Run Uzunluğu (Aşamalı Derinlik + Döngü):**
  * **Başlangıç Run'ları:** **55–65 dakika (6 Floor)** — sistemi boğmadan ama gerçek craft keyfini yaşatacak uzunlukta.
  * **Derin Katlar / Gerçek Final:** İlerledikçe açılan gizli katlarla **85–110 dakika (9–10 Floor)**.
  * **Opsiyonel Döngü (Loop):** Boss sonrası tüm craft ve Eserlerle **2+ saatlik** giderek sertleşen kaosa devam etme seçeneği.
  * **Oda-Bazlı Otomatik Kayıt (Suspend & Resume):** Her Room tamamlandığında otomatik kayıt alınır; oyuncu mobilde run'ı parça parça tamamlayabilir.
* **Floor Konsepti:** Her Floor farklı bir karanlık fantastik bölge/biyom *(ör. Küllü Katedral, Zincirli Mahzen, Donmuş Çan Kulesi, Yüzen Kemik Köprüleri)*.
* **Room Tipleri:**
  * **Savaş (Combat):** Standart düşman dalgaları, duvar/sütun etkileşimli arenalar.
  * **Sunak / Ritüel (Ödül):** Yeni bir Öz, Form veya Mühür seçimi.
  * **Bedel / Anlaşma:** Risk-ödül lanetleri ve nadir **"Daireyi Kır"** seçeneği.
  * **Zanaat / Demirci (Dükkan):** Run içi toplanan özlerle mevcut parçaları yükseltme veya takas.
  * **Gizli Oda:** Nadir Eserler ve sürpriz mekanikler.
  * **Muhafız (Boss):** Parçalanabilir zırhlı, ağır mekanikli ve ragdoll tepkili özel boss savaşları.

---

## 8. İlk Oynanabilir Prototip (Vertical Slice) Kapsamı

İlk geliştirmede tüm 12 özü aynı anda yapmak yerine, oyunun **gerçekten eğlenceli olup olmadığını** en hızlı kanıtlayacak çekirdek set:

* **Özler (3 adet):** `Ateş`, `Buz`, `Boşluk` *(Hem komşu **Buz+Boşluk**, hem istisna **Ateş↔Buz Termal Şok** anında test edilir!)*
* **Formlar (4 adet):** `Ağır Küre (Gülle)`, `İnce Mızrak / Totem`, `Şok Dalgası`, `Melee Ağır Yumruk / Yarma`
* **Mühürler (4 adet):** `Ağır Kütle / Savurma`, `Çekim / Mıknatıs`, `Sekme`, `Gecikme / Yankı`
* **Düşmanlar (2 arketip):** Hızlı/hafif koşucu + Ağır/zırhlı yakın dövüşçü
* **Çevre:** 1 karanlık stilize arena (duvarlar, sütunlar, 3–4 atılabilir taş/obje)
* **Oda Döngüsü:** 3–4 bağlantılı Room + 1 mini-boss odası

---

## 9. Geliştirme Yol Haritası

| Faz | Odak | Çıktı |
| :---: | :--- | :--- |
| **Faz 0** | Proje & Mimari Kurulum | Unity URP projesi, klasör yapısı, girdi (Input System) ve sahne temeli. |
| **Faz 1** | **Çekirdek Hissiyat ("Greybox")** | Birinci şahıs hareket, Model 1 çift el dokunmatik kontrol, tek tuş Blok/Parry & Atılma, **Aktif Ragdoll** ve duvar/sütun çarpma hasarı + obje atma. |
| **Faz 2** | **`[ÖZ]+[FORM]+[MÜHÜR]` Motoru** | Modüler büyü birleştirme altyapısı, 3 Öz / 4 Form / 4 Mühür, *Termal Şok* istisna reaksiyonu, hitstop/ekran sarsıntısı. |
| **Faz 3** | **Room & Floor Döngüsü** | Prosedürel Room grafiği (Combat, Sunak, Bedel, Boss), düşman dalgaları, ödül seçimi arayüzü. |
| **Faz 4** | **Sanat, Ses & Mobil Optimizasyon** | Karanlık stilize shader & ışıklandırma, rün VFX'leri, tok ses efektleri, 60 FPS Android/iOS performans ayarları. |
| **Faz 5** | **İçerik Genişletme** | Kalan 9 Özün eklenmesi, yeni Form/Mühürler, Eserler, Floor biyomları ve büyük Boss'lar. |
