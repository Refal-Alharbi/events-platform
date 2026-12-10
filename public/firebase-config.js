// ضعي هنا إعدادات مشروع Firebase (Project settings ▸ Your apps ▸ Web app).
// ما دامت القيم تبدأ بـ YOUR_ يعمل الموقع في "وضع التجربة" (بيانات محلية في المتصفح فقط).
export const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT.firebaseapp.com",
  projectId: "YOUR_PROJECT",
  storageBucket: "YOUR_PROJECT.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID",
};

export const isConfigured = !String(firebaseConfig.apiKey).startsWith("YOUR_");
