package com.kesimci.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Parcelable;
import android.provider.MediaStore;
import android.text.InputType;
import android.view.Gravity;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Locale;

/** Sunucudaki Kesimci sitesini açar. Kayıtlar telefonda değil, sunucuda durur. */
public class AnaEkran extends Activity {
    private static final int DOSYA_SEC = 1, BILDIRIM_IZNI = 2;
    /** Güncelleme buna bakar: açık uygulama sorulmadan kapatılmaz. */
    static boolean acik() { return acikSayi > 0; }
    static boolean gorunur() { return gorunurSayi > 0; }
    private static volatile int acikSayi, gorunurSayi;
    private static int ertelenen;

    private SharedPreferences ayar;
    private FrameLayout kok;
    private WebView web;
    private boolean hataVar;
    private ValueCallback<Uri[]> bekleyen;
    private Uri fotograf;
    private boolean guncelleniyor;

    @Override
    protected void onCreate(Bundle durum) {
        super.onCreate(durum);
        acikSayi++;
        ayar = Guncelleme.ayar(this);
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        kok = new FrameLayout(this);
        kok.setBackgroundColor(getColor(R.color.koyu));
        // Sayfa durum çubuğunun, alt tuşların ve klavyenin altında kalmasın
        kok.setOnApplyWindowInsetsListener((v, i) -> {
            v.setPadding(i.getSystemWindowInsetLeft(), i.getSystemWindowInsetTop(), i.getSystemWindowInsetRight(), i.getSystemWindowInsetBottom());
            return i.consumeSystemWindowInsets();
        });
        setContentView(kok);
        if (adres().isEmpty()) adresSor(); else siteyiAc();
        Guncelleme.zamanla(this, false);
        if (Build.VERSION.SDK_INT >= 33 && !ayar.getBoolean("izinSoruldu", false)
                && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
            ayar.edit().putBoolean("izinSoruldu", true).apply();
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, BILDIRIM_IZNI);
        }
        // Bildirime dokunarak açıldıysa bir daha sorma; içeride henüz kaybolacak bir şey yok
        guncellemeyeBak(durum == null && getIntent().getBooleanExtra(Guncelleme.KUR, false));
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        if (!i.getBooleanExtra(Guncelleme.KUR, false)) return;
        ertelenen = 0;
        guncellemeyeBak(false);
    }

    @Override protected void onStart() { super.onStart(); gorunurSayi++; }
    @Override protected void onStop() { gorunurSayi--; super.onStop(); }

    // ---- güncelleme
    private void guncellemeyeBak(boolean hemen) {
        new Thread(() -> {
            try {
                Guncelleme.Surum s = Guncelleme.bul(this);
                if (s != null) runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed() || guncelleniyor) return;
                    if (hemen) guncelle(s); else if (ertelenen != s.no) guncellemeSor(s);
                });
            } catch (Exception ignored) { } // Sunucuya ulaşılamadığını site ekranı zaten söyler
        }).start();
    }

    private void guncellemeSor(Guncelleme.Surum s) {
        ertelenen = s.no;
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Light_Dialog_Alert)
                .setTitle("Yeni sürüm var")
                .setMessage("Kurulurken uygulama kapanır. Kaydetmediğiniz ölçüler varsa önce kaydedin.")
                .setPositiveButton("Şimdi kur", (d, n) -> guncelle(s))
                .setNegativeButton("Sonra", null)
                .show();
    }

    private void guncelle(Guncelleme.Surum s) {
        if (guncelleniyor) return;
        guncelleniyor = true;
        bildir("Güncelleme indiriliyor…");
        new Thread(() -> {
            boolean oldu = true;
            try { Guncelleme.kur(getApplicationContext(), s); } catch (Exception e) { oldu = false; }
            boolean basladi = oldu;
            runOnUiThread(() -> {
                guncelleniyor = false;
                if (!basladi) bildir("Güncelleme indirilemedi. Sonra yeniden deneyin.");
            });
        }).start();
    }

    /** Kişinin yazdığı adres; yoksa derlemede verilen. */
    private String adres() { return Guncelleme.adres(this); }

    /** "sunucu:4300" gibi yazımı da kabul eder. Geçersizse null döner. */
    private static String adresDuzelt(String yazi) {
        String s = yazi.trim();
        if (s.isEmpty()) return null;
        if (!s.contains("://")) s = "http://" + s;
        Uri u = Uri.parse(s);
        String sema = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.ROOT), ad = u.getHost();
        if (!(sema.equals("http") || sema.equals("https")) || ad == null || ad.isEmpty() || u.getUserInfo() != null) return null;
        return sema + "://" + ad.toLowerCase(Locale.ROOT) + (u.getPort() > 0 ? ":" + u.getPort() : "");
    }

    // ---- bağlantı ekranları
    private int dp(int x) { return Math.round(x * getResources().getDisplayMetrics().density); }

    private TextView yazi(String s, int boy, int renk) {
        TextView t = new TextView(this);
        t.setText(s); t.setTextSize(boy); t.setTextColor(renk); t.setPadding(0, 0, 0, dp(14));
        return t;
    }

    private Button dugme(String s, boolean ana, Runnable is) {
        Button b = new Button(this);
        b.setText(s); b.setAllCaps(false); b.setTextSize(16);
        b.setTextColor(ana ? 0xFF12304A : Color.WHITE);
        b.getBackground().setTint(ana ? 0xFF4ADE80 : 0xFF2B5273);
        b.setOnClickListener(v -> is.run());
        return b;
    }

    private LinearLayout sutun() {
        webKapat();
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.VERTICAL);
        l.setGravity(Gravity.CENTER_VERTICAL);
        l.setPadding(dp(28), dp(28), dp(28), dp(28));
        kok.removeAllViews();
        kok.addView(l);
        return l;
    }

    private void adresSor() {
        LinearLayout l = sutun();
        l.addView(yazi("Kesimci", 30, Color.WHITE));
        l.addView(yazi("Kesimci sunucusunun adresini yazın.", 16, 0xFFC9D6E2));
        EditText e = new EditText(this);
        e.setHint("Örnek: sunucu-adi:4300"); e.setHintTextColor(0xFF9DB0C2); e.setTextColor(Color.WHITE);
        e.setSingleLine(true); e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        e.setText(adres());
        l.addView(e);
        TextView h = yazi("", 15, 0xFFF2C879);
        l.addView(h);
        Button[] b = new Button[1];
        b[0] = dugme("Bağlan", true, () -> {
            String a = adresDuzelt(e.getText().toString());
            if (a == null) { h.setText("Adres okunamadı. Örnek yazım: sunucu-adi:4300"); return; }
            b[0].setEnabled(false); h.setText("Bağlanıyor…");
            new Thread(() -> {
                boolean oldu = sunucuMu(a);
                runOnUiThread(() -> {
                    if (isDestroyed()) return;
                    if (oldu) { ayar.edit().putString("adres", a).apply(); siteyiAc(); }
                    else { b[0].setEnabled(true); h.setText("Bu adreste Kesimci bulunamadı. Tailscale'in açık olduğunu ve adresi kontrol edin."); }
                });
            }).start();
        });
        l.addView(b[0]);
        if (!adres().isEmpty()) l.addView(dugme("Vazgeç", false, this::siteyiAc));
    }

    private static boolean sunucuMu(String a) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(a + "/api/health").openConnection();
            c.setConnectTimeout(8000); c.setReadTimeout(8000); c.setInstanceFollowRedirects(false);
            if (c.getResponseCode() != 200) return false;
            byte[] b = new byte[16];
            try (InputStream i = c.getInputStream()) {
                int n = i.read(b);
                return n > 0 && new String(b, 0, n, StandardCharsets.UTF_8).equals("ok");
            }
        } catch (Exception e) { return false; }
        finally { if (c != null) c.disconnect(); }
    }

    private void baglantiHatasi() {
        LinearLayout l = sutun();
        l.addView(yazi("Sunucuya ulaşılamadı", 26, Color.WHITE));
        l.addView(yazi("İnternetin ve Tailscale'in açık olduğunu kontrol edin. Sunucu kapalı da olabilir.\n\n" + adres(), 16, 0xFFC9D6E2));
        l.addView(dugme("Yeniden dene", true, this::siteyiAc));
        l.addView(dugme("Adresi değiştir", false, this::adresSor));
    }

    // ---- site
    private boolean bizim(Uri u) {
        String a = u.toString();
        return a.equals(adres()) || a.startsWith(adres() + "/");
    }

    private void webKapat() {
        secimBitti(null);
        if (web == null) return;
        kok.removeView(web); web.destroy(); web = null;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void siteyiAc() {
        webKapat();
        kok.removeAllViews();
        hataVar = false;
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.koyu));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> geri, FileChooserParams p) {
                secimBitti(null);
                bekleyen = geri;
                dosyaSec(Arrays.toString(p.getAcceptTypes()).contains("image/"));
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            // Yalnızca kendi sitemiz uygulamanın içinde açılır
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (bizim(r.getUrl())) return false;
                String sema = String.valueOf(r.getUrl().getScheme());
                if (sema.equals("http") || sema.equals("https")) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (Exception e) { bildir("Bunu açacak uygulama bulunamadı."); }
                }
                return true;
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (!r.isForMainFrame() || hataVar) return;
                hataVar = true;
                kok.post(AnaEkran.this::baglantiHatasi);
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                kok.post(AnaEkran.this::siteyiAc);
                return true;
            }
        });
        kok.addView(web, new FrameLayout.LayoutParams(-1, -1));
        web.loadUrl(adres() + "/");
    }

    private void bildir(String s) { Toast.makeText(this, s, Toast.LENGTH_LONG).show(); }

    // ---- resim ve kesim listesi seçme
    private void dosyaSec(boolean resim) {
        Intent sec = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(resim ? "image/*" : "*/*");
        Intent ac = sec;
        if (resim) {
            ac = Intent.createChooser(sec, "Ölçü listesinin resmi");
            Intent kamera = kamera();
            if (kamera != null) ac.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Parcelable[]{kamera});
        }
        try { startActivityForResult(ac, DOSYA_SEC); }
        catch (Exception e) { secimBitti(null); bildir("Dosya seçici açılamadı."); }
    }

    /** Fotoğraf galeride boş bir kayda yazılır; böylece kamera ve depolama izni gerekmez. */
    private Intent kamera() {
        if (Build.VERSION.SDK_INT < 29) return null;
        try {
            ContentValues d = new ContentValues();
            d.put(MediaStore.Images.Media.DISPLAY_NAME, "kesimci-" + System.currentTimeMillis() + ".jpg");
            d.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
            fotograf = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, d);
        } catch (Exception e) { fotograf = null; }
        if (fotograf == null) return null;
        Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, fotograf);
        i.setClipData(ClipData.newRawUri("", fotograf));
        return i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
    }

    /** Siteye seçimi bildirir. Kullanılmayan boş fotoğraf kaydını siler. */
    private void secimBitti(Uri secilen) {
        if (fotograf != null && !fotograf.equals(secilen)) {
            try { getContentResolver().delete(fotograf, null, null); } catch (Exception ignored) { }
        }
        fotograf = null;
        if (bekleyen != null) bekleyen.onReceiveValue(secilen == null ? null : new Uri[]{secilen});
        bekleyen = null;
    }

    @Override
    protected void onActivityResult(int istek, int sonuc, Intent veri) {
        super.onActivityResult(istek, sonuc, veri);
        if (istek != DOSYA_SEC) return;
        Uri secilen = null;
        if (sonuc == RESULT_OK) secilen = veri != null && veri.getData() != null ? veri.getData() : fotograf;
        secimBitti(secilen);
    }

    // ---- telefon davranışı
    @Override
    public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        // Açık pencere varsa önce onu site kapatır
        web.evaluateJavascript("!!(window.geriTusu && window.geriTusu())", y -> {
            if (!"true".equals(y)) moveTaskToBack(true);
        });
    }

    @Override protected void onDestroy() { acikSayi--; webKapat(); super.onDestroy(); }
}
