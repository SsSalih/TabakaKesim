package com.kesimci.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * Yeni sürümü sunucudaki /indir/surum.json dosyasından öğrenir, /indir/Kesimci.apk dosyasını indirip kurar.
 * Paketin bizden geldiğini Android denetler: imzası farklı olan paket kurulmaz.
 */
final class Guncelleme {
    static final String KUR = "kur";
    private static final int IS = 1, BILDIRIM = 1;
    private static final int EN_BUYUK = 50 << 20;
    private static final long GUN = 24 * 60 * 60 * 1000L;

    static final class Surum {
        final int no; final String ozet;
        Surum(int no, String ozet) { this.no = no; this.ozet = ozet; }
    }

    private Guncelleme() { }

    static SharedPreferences ayar(Context c) { return c.getSharedPreferences("ayar", Context.MODE_PRIVATE); }

    static String adres(Context c) { return ayar(c).getString("adres", c.getString(R.string.adres)); }

    /** Uygulama kapalıyken de sunucuya bakılsın. Android'in izin verdiği en sık aralık 15 dakikadır. */
    static void zamanla(Context c, boolean yenile) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        if (!yenile && js.getPendingJob(IS) != null) return;
        try {
            js.schedule(new JobInfo.Builder(IS, new ComponentName(c, GuncelleIsi.class))
                    .setPeriodic(15 * 60 * 1000L).setPersisted(true)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build());
        } catch (RuntimeException e) { Log.e("Kesimci", "Güncelleme denetimi zamanlanamadı", e); } // Uygulama yine de açılsın
    }

    // ---- sunucu
    /** Yüklü olandan yeni sürüm varsa döner, yoksa null. */
    static Surum bul(Context c) throws Exception {
        if (adres(c).isEmpty()) return null;
        JSONObject j = new JSONObject(new String(indir(adres(c) + "/indir/surum.json", 4096), StandardCharsets.UTF_8));
        int no = j.getInt("surum");
        return no > yuklu(c) ? new Surum(no, j.getString("sha256")) : null;
    }

    static int yuklu(Context c) throws PackageManager.NameNotFoundException {
        return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionCode;
    }

    private static byte[] indir(String url, int enBuyuk) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        try {
            h.setConnectTimeout(15000); h.setReadTimeout(30000);
            h.setInstanceFollowRedirects(false); h.setUseCaches(false);
            if (h.getResponseCode() != 200) throw new IOException("yanıt " + h.getResponseCode());
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] b = new byte[16384];
            try (InputStream i = h.getInputStream()) {
                for (int n; (n = i.read(b)) > 0; ) {
                    o.write(b, 0, n);
                    if (o.size() > enBuyuk) throw new IOException("dosya çok büyük");
                }
            }
            return o.toByteArray();
        } finally { h.disconnect(); }
    }

    // ---- kurulum
    /** İndirir ve kurulumu başlatır. Sonuç GuncelleAlici'ya gelir; kurulum olursa Android uygulamayı kapatır. */
    static synchronized void kur(Context c, Surum s) throws Exception {
        byte[] apk = indir(adres(c) + "/indir/Kesimci.apk", EN_BUYUK);
        StringBuilder ozet = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(apk)) ozet.append(String.format("%02x", b));
        if (!ozet.toString().equalsIgnoreCase(s.ozet)) throw new IOException("paket eksik indi");

        PackageInstaller pi = c.getPackageManager().getPackageInstaller();
        for (PackageInstaller.SessionInfo eski : pi.getMySessions()) birak(c, eski.getSessionId());
        PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        p.setAppPackageName(c.getPackageName());
        p.setSize(apk.length);
        if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int no = pi.createSession(p);
        try (PackageInstaller.Session o = pi.openSession(no)) {
            try (OutputStream y = o.openWrite("Kesimci.apk", 0, apk.length)) { y.write(apk); o.fsync(y); }
            Intent i = new Intent(c, GuncelleAlici.class).putExtra("surum", s.no);
            // Sonucu Android bu niyete yazar, o yüzden değiştirilebilir olmalı
            int bayrak = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            o.commit(PendingIntent.getBroadcast(c, no, i, bayrak).getIntentSender());
        } catch (Exception e) { birak(c, no); throw e; }
    }

    static void birak(Context c, int oturum) {
        try { c.getPackageManager().getPackageInstaller().abandonSession(oturum); } catch (Exception ignored) { }
    }

    // ---- bildirim
    /** Aynı sürüm için günde en çok bir kez hatırlatır. */
    static void hazirBildir(Context c, int no) {
        SharedPreferences a = ayar(c);
        long simdi = System.currentTimeMillis(), gecen = simdi - a.getLong("bildirimZamani", 0);
        if (a.getInt("bildirilen", 0) == no && gecen >= 0 && gecen < GUN) return;
        if (bildir(c, "Kesimci'nin yeni sürümü hazır", "İndirip kurmak için dokunun.", true))
            a.edit().putInt("bildirilen", no).putLong("bildirimZamani", simdi).apply();
    }

    /** Bildirimlere izin yoksa false döner. */
    static boolean bildir(Context c, String baslik, String yazi, boolean kur) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (!nm.areNotificationsEnabled()) return false;
        nm.createNotificationChannel(new NotificationChannel("guncelleme", "Güncellemeler", NotificationManager.IMPORTANCE_DEFAULT));
        Intent i = new Intent(c, AnaEkran.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (kur) i.putExtra(KUR, true);
        PendingIntent ac = PendingIntent.getActivity(c, kur ? 1 : 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        nm.notify(BILDIRIM, new Notification.Builder(c, "guncelleme")
                .setSmallIcon(R.drawable.bildirim).setColor(c.getColor(R.color.koyu))
                .setContentTitle(baslik).setContentText(yazi)
                .setContentIntent(ac).setAutoCancel(true).build());
        return true;
    }
}
