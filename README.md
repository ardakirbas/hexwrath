# Mühür Kıran

3D, First-Person, Klasik Roguelite, **Aktif Ragdoll** mobil oyun projesi.

## Proje Yapısı

- `unity/` — Asıl **Unity (URP)** proje iskeleti ve C# çekirdek sistemleri.
- `web-prototype/` — Hızlı iterasyon için tarayıcı tabanlı 3D prototip (`Three.js` + `Rapier3D`).
- `.github/workflows/` — PC olmadan bulutta Android `.apk` üretmek için **GameCI / GitHub Actions** iş akışları:
  - `unity-activation.yml`: Tek seferlik ücretsiz Unity Personal lisans isteği (`.alf`) üretir.
  - `unity-build.yml`: Android `.apk` derlemesini bulutta çalıştırıp indirilebilir çıktı üretir.

## PC Olmadan Unity Lisans Kurulumu (Telefondan Tek Seferlik)

Unity hesabını **Google** ile açtığın için en sorunsuz yöntem `.alf` → `.ulf` (manuel aktivasyon) yöntemidir:

1. GitHub uygulamasından veya tarayıcıdan bu deponun **Actions** sekmesine gir.
2. Soldan **"Unity License Activation (.alf)"** iş akışını seçip **"Run workflow"** butonuna bas.
3. İşlem bitince oluşan **`Unity_v2022.3.50f1.alf`** dosyasını (Artifacts bölümünden) indir.
4. [license.unity3d.com/manual](https://license.unity3d.com/manual) adresine Unity hesabınla girip `.alf` dosyasını yükle; **Personal (ücretsiz)** seçeneğini işaretle ve sana verilen **`.ulf`** dosyasını indir.
5. Bu deponun **Settings → Secrets and variables → Actions** bölümüne şu Secret'ı ekle:
   - `UNITY_LICENSE` → İndirdiğin `.ulf` dosyasının içindeki tüm metin.
   - *(Opsiyonel ama önerilir)* Unity ID ayarlarından bir şifre eklersen `UNITY_EMAIL` ve `UNITY_PASSWORD` da ekleyebilirsin.
6. Artık **Actions → "Build Android APK (Unity)"** iş akışını çalıştırdığında bulutta gerçek **`.apk`** üretilecek!

## Geliştirme Stratejisi

1. **Altyapı (Hazır):** GitHub + Unity URP iskeleti + GameCI Android `.apk` workflow'ları.
2. **Prototip:** `web-prototype/` ile 12'li Öz Dairesi, `[ÖZ] + [FORM] + [MÜHÜR]`, Aktif Ragdoll ve Model 1 çift el kontrollerini telefonunda saniyeler içinde test et.
3. **Final:** Cilalanmış mekanikleri `unity/` projesine taşıyıp GitHub Actions üzerinden Android `.apk` çıkar.
