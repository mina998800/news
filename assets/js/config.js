/* إعدادات موقع «في لحظة» — عدّل من هنا */
window.FILAHZA = {
  siteName: "في لحظة",
  slogan: "الخبر في لحظة",

  /* ملف الأخبار المولّد تلقائيًا */
  newsDataUrl: "data/news.json",

  /* إعادة تحميل الأخبار داخل الصفحة كل كام دقيقة */
  refreshMinutes: 15,

  /* الاشتراك بالبريد:
     اعمل حساب مجاني على buttondown.com وانسخ اسم المستخدم هنا،
     أو حط رابط فورم جاهز (Action URL) بدل السطرين. */
  newsletter: {
    endpoint: "" /* مثال: "https://buttondown.email/api/emails/embed-subscribe/USERNAME" */
  },

  /* قنوات البث المباشر (يوتيوب) */
  liveChannels: [
    { name: "الجزيرة",          channelId: "UCfiwzLy-8yKzIbsmZTzxDgw" },
    { name: "العربية",          channelId: "UCahpxixMCwoANAftn6IxkTg" },
    { name: "سكاي نيوز عربية",   channelId: "UCIJXOvggjKtCagMfxvcCzAA" },
    { name: "الحدث",            channelId: "UCrj5BGAhtWxDfqbza9T9hqA" },
    { name: "الجزيرة مباشر",     channelId: "UCCv1Pd24oPErw5S7zJWltnQ" }
  ]
};
