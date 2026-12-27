import { AppLanguage } from '../types/masjid';

export interface TranslationBundle {
  appName: string;
  tagline: string;
  yourLocation: string;
  changeLocation: string;
  currentPrayer: string;
  currentTime: string;
  timeActive: string;
  whereJamaatNow: string;
  noJamaatNow: string;
  viewAllNearby: string;
  nearbyMasjids: string;
  quickActions: string;
  findNearby: string;
  liveMap: string;
  searchMasjid: string;
  travelMode: string;
  highwayMode: string;
  cityMode: string;
  favourites: string;
  prayerTimetable: string;
  home: string;
  map: string;
  search: string;
  profile: string;
  viewDetails: string;
  navigate: string;
  azaan: string;
  jamaat: string;
  walking: string;
  driving: string;
  upcomingMasjid: string;
  adminDashboard: string;
  signInGoogle: string;
  signOut: string;
  verified: string;
  unverified: string;
  reportTiming: string;
}

export const TRANSLATIONS: Record<AppLanguage, TranslationBundle> = {
  en: {
    appName: 'Smart Masjid Finder',
    tagline: 'Find Your Masjid. Never Miss Your Jamaat.',
    yourLocation: 'Your Location',
    changeLocation: 'Change',
    currentPrayer: 'Current Prayer',
    currentTime: 'Current Time',
    timeActive: 'Time Active',
    whereJamaatNow: 'Where Is Jamaat Happening Now?',
    noJamaatNow: 'No nearby masjid has Jamaat happening right now.',
    viewAllNearby: 'View All Nearby Masjids',
    nearbyMasjids: 'Nearby Masjids',
    quickActions: 'Quick Actions',
    findNearby: 'Find Nearby',
    liveMap: 'Live Map',
    searchMasjid: 'Search Masjid',
    travelMode: 'Travel Mode',
    highwayMode: 'Highway Mode',
    cityMode: 'City Mode',
    favourites: 'Favourites',
    prayerTimetable: 'Timetable',
    home: 'Home',
    map: 'Map',
    search: 'Search',
    profile: 'Profile',
    viewDetails: 'View Details',
    navigate: 'Navigate',
    azaan: 'Azaan',
    jamaat: 'Jamaat',
    walking: 'walk',
    driving: 'drive',
    upcomingMasjid: 'Upcoming Masjid',
    adminDashboard: 'Admin Dashboard',
    signInGoogle: 'Sign in with Google',
    signOut: 'Sign Out',
    verified: 'Verified',
    unverified: 'Unverified',
    reportTiming: 'Report Timing',
  },
  ur: {
    appName: 'اسمارٹ مسجد فائنڈر',
    tagline: 'اپنی مسجد تلاش کریں۔ جماعت کبھی نہ چھوڑیں۔',
    yourLocation: 'آپ کا مقام',
    changeLocation: 'تبدیل کریں',
    currentPrayer: 'موجودہ نماز',
    currentTime: 'موجودہ وقت',
    timeActive: 'کا وقت جاری ہے',
    whereJamaatNow: 'اس وقت جماعت کہاں ہو رہی ہے؟',
    noJamaatNow: 'اس وقت قریب کسی مسجد میں جماعت نہیں ہو رہی۔',
    viewAllNearby: 'قریبی تمام مساجد دیکھیں',
    nearbyMasjids: 'قریبی مساجد',
    quickActions: 'فوری اختیارات',
    findNearby: 'قریبی مساجد',
    liveMap: 'لائیو نقشہ',
    searchMasjid: 'مسجد تلاش کریں',
    travelMode: 'سفر موڈ',
    highwayMode: 'ہائی وے موڈ',
    cityMode: 'شہر موڈ',
    favourites: 'پسندیدہ',
    prayerTimetable: 'اوقاتِ نماز',
    home: 'ہوم',
    map: 'نقشہ',
    search: 'تلاش',
    profile: 'پروفائل',
    viewDetails: 'تفصیلات',
    navigate: 'راستہ دکھائیں',
    azaan: 'اذان',
    jamaat: 'جماعت',
    walking: 'پیدل',
    driving: 'گاڑی',
    upcomingMasjid: 'آگے آنے والی مسجد',
    adminDashboard: 'ایڈمن ڈیش بورڈ',
    signInGoogle: 'گوگل سے سائن ان کریں',
    signOut: 'سائن آؤٹ',
    verified: 'تصدیق شدہ',
    unverified: 'غیر تصدیق شدہ',
    reportTiming: 'وقت اپڈیٹ کریں',
  },
  hi: {
    appName: 'स्मार्ट मस्जिद फाइंडर',
    tagline: 'अपनी मस्जिद खोजें। जमात कभी न छोड़ें।',
    yourLocation: 'आपका स्थान',
    changeLocation: 'बदलें',
    currentPrayer: 'वर्तमान नमाज़',
    currentTime: 'वर्तमान समय',
    timeActive: 'का समय सक्रिय है',
    whereJamaatNow: 'अभी जमात कहाँ हो रही है?',
    noJamaatNow: 'अभी किसी नजदीकी मस्जिद में जमात नहीं हो रही है।',
    viewAllNearby: 'सभी नजदीकी मस्जिदें देखें',
    nearbyMasjids: 'नजदीकी मस्जिदें',
    quickActions: 'त्वरित विकल्प',
    findNearby: 'नजदीकी मस्जिद',
    liveMap: 'लाइव मैप',
    searchMasjid: 'मस्जिद खोजें',
    travelMode: 'ट्रैवल मोड',
    highwayMode: 'हाईवे मोड',
    cityMode: 'सिटी मोड',
    favourites: 'पसंदीदा',
    prayerTimetable: 'नमाज़ समय-सारणी',
    home: 'होम',
    map: 'मैप',
    search: 'खोजें',
    profile: 'प्रोफ़ाइल',
    viewDetails: 'विवरण देखें',
    navigate: 'नेविगेट करें',
    azaan: 'अज़ान',
    jamaat: 'जमात',
    walking: 'पैदल',
    driving: 'ड्राइव',
    upcomingMasjid: 'आगे आने वाली मस्जिद',
    adminDashboard: 'एडमिन डैशबोर्ड',
    signInGoogle: 'Google से साइन इन करें',
    signOut: 'साइन आउट',
    verified: 'सत्यापित',
    unverified: 'असत्यापित',
    reportTiming: 'समय रिपोर्ट करें',
  },
  ar: {
    appName: 'باحث المساجد الذكي',
    tagline: 'اعثر على مسجدك. لا تفوتك صلاة الجماعة.',
    yourLocation: 'موقعك الحالي',
    changeLocation: 'تغيير',
    currentPrayer: 'الصلاة الحالية',
    currentTime: 'الوقت الحالي',
    timeActive: 'وقت الصلاة نشط',
    whereJamaatNow: 'أين تقام صلاة الجماعة الآن؟',
    noJamaatNow: 'لا توجد جماعة تقام حالياً في مسجد قريب.',
    viewAllNearby: 'عرض جميع المساجد القريبة',
    nearbyMasjids: 'المساجد القريبة',
    quickActions: 'اختصارات سريعة',
    findNearby: 'مساجد قريبة',
    liveMap: 'الخريطة الحية',
    searchMasjid: 'بحث عن مسجد',
    travelMode: 'وضع السفر',
    highwayMode: 'وضع الطريق السريع',
    cityMode: 'وضع المدينة',
    favourites: 'المفضلة',
    prayerTimetable: 'مواقيت الصلاة',
    home: 'الرئيسية',
    map: 'الخريطة',
    search: 'بحث',
    profile: 'الملف',
    viewDetails: 'التفاصيل',
    navigate: 'الاتجاهات',
    azaan: 'الأذان',
    jamaat: 'الإقامة',
    walking: 'مشي',
    driving: 'قيادة',
    upcomingMasjid: 'المسجد القادم',
    adminDashboard: 'لوحة الإدارة',
    signInGoogle: 'تسجيل الدخول بـ Google',
    signOut: 'تسجيل الخروج',
    verified: 'موثق',
    unverified: 'غير موثق',
    reportTiming: 'تحديث الوقت',
  },
};

export function isRtlLanguage(lang: AppLanguage): boolean {
  return lang === 'ur' || lang === 'ar';
}
