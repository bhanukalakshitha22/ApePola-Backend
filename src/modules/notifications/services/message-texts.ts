import { NotificationEvent as E } from '../enums/notification-event.enum.js';

type Lang = 'en' | 'si' | 'ta';
type Data = Record<string, string>;
type Text = { title: string; body: string };

/** Reasons that the system gives. Everything else was written by a person and stays as it is. */
const reasons: Record<string, Record<Lang, string>> = {
  NOT_PAID: { en: 'It was not paid in time.', si: 'නියමිත කාලය තුළ ගෙවීම් කර නැත.', ta: 'குறித்த நேரத்தில் பணம் செலுத்தப்படவில்லை.' },
  NO_ANSWER: { en: 'The shop did not answer in 24 hours.', si: 'පැය 24ක් තුළ සාප්පුව පිළිතුරු දුන්නේ නැත.', ta: '24 மணி நேரத்தில் கடை பதிலளிக்கவில்லை.' },
  BY_CUSTOMER: { en: 'The customer cancelled it.', si: 'පාරිභෝගිකයා එය අවලංගු කළා.', ta: 'வாடிக்கையாளர் ரத்து செய்தார்.' },
};
const why = (lang: Lang, reason: string) => reasons[reason]?.[lang] ?? `${{ en: 'Reason', si: 'හේතුව', ta: 'காரணம்' }[lang]}: ${reason}`;

const alerts: Record<string, Record<Lang, string>> = {
  LATE: { en: 'The money came after the order was cancelled. A refund is waiting.', si: 'ඇණවුම අවලංගු වූ පසු මුදල් ලැබුණා. ආපසු ගෙවීමක් බලා සිටී.', ta: 'ஆர்டர் ரத்தான பின் பணம் வந்தது. பணம் திரும்பல் காத்திருக்கிறது.' },
  TWICE: { en: 'The customer paid twice. A refund is waiting.', si: 'පාරිභෝගිකයා දෙවරක් ගෙවා ඇත. ආපසු ගෙවීමක් බලා සිටී.', ta: 'வாடிக்கையாளர் இருமுறை செலுத்தினார். பணம் திரும்பல் காத்திருக்கிறது.' },
  AMOUNT: { en: 'The amount is not right, so the order is not paid.', si: 'මුදල නිවැරදි නැත, එබැවින් ඇණවුම ගෙවා නැත.', ta: 'தொகை சரியில்லை, எனவே ஆர்டர் செலுத்தப்படவில்லை.' },
  CHARGED_BACK: { en: 'The bank took the money back. The seller\'s money stays on hold.', si: 'බැංකුව මුදල් ආපසු ගත්තා. විකුණන්නාගේ මුදල් රඳවා ඇත.', ta: 'வங்கி பணத்தைத் திரும்பப் பெற்றது. விற்பனையாளரின் பணம் நிறுத்தி வைக்கப்பட்டுள்ளது.' },
};

/** Words and short sentences: [English, Sinhala, Tamil]. */
const lists: Record<'type' | 'unit' | 'often' | 'step' | 'return' | 'custom', Record<string, [string, string, string]>> = {
  type: { shop: ['A shop', 'සාප්පුවක්', 'ஒரு கடை'], maker: ['A maker', 'නිෂ්පාදකයෙක්', 'ஒரு உற்பத்தியாளர்'], farm: ['A farm', 'ගොවිපළක්', 'ஒரு பண்ணை'], hotel: ['A hotel', 'හෝටලයක්', 'ஒரு ஹோட்டல்'], restaurant: ['A restaurant', 'අවන්හලක්', 'ஒரு உணவகம்'], retailer: ['A retailer', 'සිල්ලර වෙළෙන්දෙක්', 'ஒரு சில்லறை விற்பனையாளர்'], exporter: ['An exporter', 'අපනයනකරුවෙක්', 'ஒரு ஏற்றுமதியாளர்'], other: ['A business', 'ව්‍යාපාරයක්', 'ஒரு வணிகம்'] },
  unit: { piece: ['pieces', 'කෑලි', 'துண்டுகள்'], set: ['sets', 'කට්ටල', 'தொகுப்புகள்'], kg: ['kg', 'කි.ග්‍රෑ.', 'கி.கி.'], g: ['g', 'ග්‍රෑ.', 'கி.'], litre: ['litres', 'ලීටර්', 'லிட்டர்'], metre: ['metres', 'මීටර්', 'மீட்டர்'], pack: ['packs', 'පැකට්', 'பாக்கெட்டுகள்'], box: ['boxes', 'පෙට්ටි', 'பெட்டிகள்'], dozen: ['dozen', 'දුසිම්', 'டஜன்'], bundle: ['bundles', 'මිටි', 'கட்டுகள்'] },
  often: { once: ['one time', 'එක් වරක්', 'ஒரு முறை'], daily: ['every day', 'දිනපතා', 'தினமும்'], weekly: ['every week', 'සතිපතා', 'வாரந்தோறும்'], monthly: ['every month', 'මාසිකව', 'மாதந்தோறும்'] },
  step: { confirmed: ['Confirmed', 'තහවුරු කළා', 'உறுதி செய்யப்பட்டது'], in_production: ['In production', 'නිෂ්පාදනය වෙමින්', 'உற்பத்தியில்'], ready: ['Ready', 'සූදානම්', 'தயார்'], dispatched: ['Dispatched', 'යැව්වා', 'அனுப்பப்பட்டது'], delivered: ['Delivered', 'ලැබුණා', 'வழங்கப்பட்டது'] },
  return: {
    refund_offered: ['The shop offers a part of the money back. Please accept it, or ask our support team.', 'සාප්පුව මුදලින් කොටසක් ආපසු දීමට ඉදිරිපත් වේ. කරුණාකර පිළිගන්න, නැතහොත් අපගේ සහාය කණ්ඩායමෙන් විමසන්න.', 'கடை பணத்தின் ஒரு பகுதியைத் திருப்பித் தர முன்வருகிறது. ஏற்கவும் அல்லது எங்கள் உதவிக் குழுவிடம் கேட்கவும்.'],
    send_back: ['It is approved. Please give the product back to the shop.', 'එය අනුමතයි. කරුණාකර භාණ්ඩය සාප්පුවට ආපසු දෙන්න.', 'அங்கீகரிக்கப்பட்டது. பொருளைக் கடைக்குத் திருப்பித் தரவும்.'],
    replace: ['The shop will send a new product.', 'සාප්පුව නව භාණ්ඩයක් එවනු ඇත.', 'கடை புதிய பொருளை அனுப்பும்.'],
    replacement_sent: ['The new product was sent. Please tell us when it arrives.', 'නව භාණ්ඩය යවා ඇත. එය ලැබුණු විට අපට දන්වන්න.', 'புதிய பொருள் அனுப்பப்பட்டது. வந்ததும் எங்களுக்குத் தெரிவிக்கவும்.'],
    with_support: ['Our support team will decide.', 'අපගේ සහාය කණ්ඩායම තීරණය කරනු ඇත.', 'எங்கள் உதவிக் குழு முடிவு செய்யும்.'],
    refunded: ['The refund is approved. We will tell you when the money is sent.', 'ආපසු ගෙවීම අනුමතයි. මුදල් යැවූ විට අපි දන්වන්නෙමු.', 'பணத்தைத் திருப்பித் தருவது அங்கீகரிக்கப்பட்டது. பணம் அனுப்பியதும் தெரிவிப்போம்.'],
    seller_pays: ['It ended with a refund from your balance.', 'එය ඔබේ ශේෂයෙන් ආපසු ගෙවීමකින් අවසන් විය.', 'உங்கள் இருப்பிலிருந்து பணம் திருப்பித் தரப்பட்டு முடிந்தது.'],
    apepola_pays: ['It ended with a refund from ApePola. You keep your money.', 'එය ApePola වෙතින් ආපසු ගෙවීමකින් අවසන් විය. ඔබේ මුදල් ඔබ සතුයි.', 'ApePola பணத்தைத் திருப்பித் தந்து முடிந்தது. உங்கள் பணம் உங்களுடையதே.'],
    answer: ['Support asks you to replace the product, or to take it back.', 'භාණ්ඩය මාරු කර දීමට හෝ ආපසු ගැනීමට සහාය කණ්ඩායම ඉල්ලයි.', 'பொருளை மாற்றித் தர அல்லது திரும்பப் பெற உதவிக் குழு கேட்கிறது.'],
    agreed: ['The customer accepted your offer.', 'පාරිභෝගිකයා ඔබේ යෝජනාව පිළිගත්තා.', 'வாடிக்கையாளர் உங்கள் சலுகையை ஏற்றார்.'],
    refused: ['The return was not accepted.', 'ආපසු දීම පිළිගත්තේ නැත.', 'திருப்பித் தருதல் ஏற்கப்படவில்லை.'],
    closed: ['It is closed.', 'එය අවසන්.', 'இது முடிந்தது.'],
  },
  custom: {
    sent: ['A customer asks for a custom order. Please send an offer.', 'පාරිභෝගිකයෙක් විශේෂ ඇණවුමක් ඉල්ලයි. කරුණාකර යෝජනාවක් එවන්න.', 'ஒரு வாடிக்கையாளர் சிறப்பு ஆர்டர் கேட்கிறார். சலுகையை அனுப்பவும்.'],
    changed: ['The customer changed the request. Please send a new offer.', 'පාරිභෝගිකයා ඉල්ලීම වෙනස් කළා. කරුණාකර නව යෝජනාවක් එවන්න.', 'வாடிக்கையாளர் கோரிக்கையை மாற்றினார். புதிய சலுகையை அனுப்பவும்.'],
    question: ['The shop has a question.', 'සාප්පුවට ප්‍රශ්නයක් ඇත.', 'கடைக்கு ஒரு கேள்வி உள்ளது.'],
    answer: ['The customer answered your question.', 'පාරිභෝගිකයා ඔබේ ප්‍රශ්නයට පිළිතුරු දුන්නා.', 'வாடிக்கையாளர் உங்கள் கேள்விக்குப் பதிலளித்தார்.'],
    offer: ['The shop sent you an offer. You can accept or reject it.', 'සාප්පුව ඔබට යෝජනාවක් එව්වා. ඔබට එය පිළිගැනීමට හෝ ප්‍රතික්ෂේප කිරීමට හැක.', 'கடை உங்களுக்கு ஒரு சலுகை அனுப்பியது. ஏற்கலாம் அல்லது நிராகரிக்கலாம்.'],
    accepted: ['The customer accepted your offer. Start after the payment.', 'පාරිභෝගිකයා ඔබේ යෝජනාව පිළිගත්තා. ගෙවීමෙන් පසු ආරම්භ කරන්න.', 'வாடிக்கையாளர் உங்கள் சலுகையை ஏற்றார். பணம் செலுத்திய பின் தொடங்கவும்.'],
    offer_rejected: ['The customer rejected your offer.', 'පාරිභෝගිකයා ඔබේ යෝජනාව ප්‍රතික්ෂේප කළා.', 'வாடிக்கையாளர் உங்கள் சலுகையை நிராகரித்தார்.'],
    rejected: ['The shop cannot make this order.', 'සාප්පුවට මෙම ඇණවුම සෑදිය නොහැක.', 'கடையால் இந்த ஆர்டரைச் செய்ய முடியாது.'],
    cancelled: ['The customer cancelled the request.', 'පාරිභෝගිකයා ඉල්ලීම අවලංගු කළා.', 'வாடிக்கையாளர் கோரிக்கையை ரத்து செய்தார்.'],
  },
};
const word = (list: keyof typeof lists, key: string, lang: Lang) => lists[list][key]?.[['en', 'si', 'ta'].indexOf(lang)] ?? key ?? '';

/** Every message in three languages (NOT-04). The Sinhala and Tamil need a check by a native speaker before launch. */
const texts: Record<E, Record<Lang, (d: Data) => Text>> = {
  [E.ApplicationApproved]: {
    en: (d) => ({ title: 'Your shop is approved', body: `${d.name} is now open on ApePola.` }),
    si: (d) => ({ title: 'ඔබේ සාප්පුව අනුමතයි', body: `${d.name} දැන් අපේ පොළ හි විවෘතයි.` }),
    ta: (d) => ({ title: 'உங்கள் கடை அங்கீகரிக்கப்பட்டது', body: `${d.name} இப்போது ApePola இல் திறக்கப்பட்டுள்ளது.` }),
  },
  [E.ApplicationRejected]: {
    en: (d) => ({ title: 'Your application was not approved', body: `Reason: ${d.reason}\nYou can correct it and apply again.` }),
    si: (d) => ({ title: 'ඔබේ අයදුම්පත අනුමත වූයේ නැත', body: `හේතුව: ${d.reason}\nඔබට එය නිවැරදි කර නැවත අයදුම් කළ හැක.` }),
    ta: (d) => ({ title: 'உங்கள் விண்ணப்பம் அங்கீகரிக்கப்படவில்லை', body: `காரணம்: ${d.reason}\nதிருத்தி மீண்டும் விண்ணப்பிக்கலாம்.` }),
  },
  [E.ApplicationMoreInfo]: {
    en: (d) => ({ title: 'We need more information', body: `${d.reason}\nPlease update your application and send it again.` }),
    si: (d) => ({ title: 'අපට තවත් තොරතුරු අවශ්‍යයි', body: `${d.reason}\nඔබේ අයදුම්පත යාවත්කාලීන කර නැවත එවන්න.` }),
    ta: (d) => ({ title: 'மேலும் தகவல் தேவை', body: `${d.reason}\nவிண்ணப்பத்தைப் புதுப்பித்து மீண்டும் அனுப்பவும்.` }),
  },
  [E.DocumentRejected]: {
    en: (d) => ({ title: 'A document was not accepted', body: `Reason: ${d.reason}\nPlease send it again.` }),
    si: (d) => ({ title: 'ලේඛනයක් පිළිගත්තේ නැත', body: `හේතුව: ${d.reason}\nකරුණාකර එය නැවත එවන්න.` }),
    ta: (d) => ({ title: 'ஓர் ஆவணம் ஏற்கப்படவில்லை', body: `காரணம்: ${d.reason}\nமீண்டும் அனுப்பவும்.` }),
  },
  [E.BankAccountApproved]: {
    en: (d) => ({ title: 'Your bank account is approved', body: `Payouts will go to the account ending ${d.last4}.` }),
    si: (d) => ({ title: 'ඔබේ බැංකු ගිණුම අනුමතයි', body: `ගෙවීම් ${d.last4} න් අවසන් වන ගිණුමට යවනු ලැබේ.` }),
    ta: (d) => ({ title: 'உங்கள் வங்கிக் கணக்கு அங்கீகரிக்கப்பட்டது', body: `${d.last4} இல் முடியும் கணக்கிற்குப் பணம் அனுப்பப்படும்.` }),
  },
  [E.BankAccountRejected]: {
    en: (d) => ({ title: 'Your bank account was not approved', body: `Reason: ${d.reason}` }),
    si: (d) => ({ title: 'ඔබේ බැංකු ගිණුම අනුමත වූයේ නැත', body: `හේතුව: ${d.reason}` }),
    ta: (d) => ({ title: 'உங்கள் வங்கிக் கணக்கு அங்கீகரிக்கப்படவில்லை', body: `காரணம்: ${d.reason}` }),
  },
  [E.ProductApproved]: {
    en: (d) => ({ title: 'Your product is live', body: `Customers can now see ${d.name}.` }),
    si: (d) => ({ title: 'ඔබේ භාණ්ඩය අනුමතයි', body: `පාරිභෝගිකයන්ට දැන් ${d.name} දැකිය හැක.` }),
    ta: (d) => ({ title: 'உங்கள் பொருள் அங்கீகரிக்கப்பட்டது', body: `வாடிக்கையாளர்கள் இப்போது ${d.name} ஐப் பார்க்கலாம்.` }),
  },
  [E.ProductRejected]: {
    en: (d) => ({ title: 'Your product was not approved', body: `${d.name}\nReason: ${d.reason}\nPlease correct it and send it again.` }),
    si: (d) => ({ title: 'ඔබේ භාණ්ඩය අනුමත වූයේ නැත', body: `${d.name}\nහේතුව: ${d.reason}\nකරුණාකර නිවැරදි කර නැවත එවන්න.` }),
    ta: (d) => ({ title: 'உங்கள் பொருள் அங்கீகரிக்கப்படவில்லை', body: `${d.name}\nகாரணம்: ${d.reason}\nதிருத்தி மீண்டும் அனுப்பவும்.` }),
  },
  [E.ProductEditApproved]: {
    en: (d) => ({ title: 'Your changes are live', body: `Customers now see the new version of ${d.name}.` }),
    si: (d) => ({ title: 'ඔබේ වෙනස්කම් අනුමතයි', body: `පාරිභෝගිකයන්ට දැන් ${d.name} හි නව තොරතුරු පෙනේ.` }),
    ta: (d) => ({ title: 'உங்கள் மாற்றங்கள் அங்கீகரிக்கப்பட்டன', body: `வாடிக்கையாளர்கள் இப்போது ${d.name} இன் புதிய விவரங்களைப் பார்க்கிறார்கள்.` }),
  },
  [E.ProductEditRejected]: {
    en: (d) => ({ title: 'Your changes were not approved', body: `${d.name}\nReason: ${d.reason}\nCustomers still see the old version.` }),
    si: (d) => ({ title: 'ඔබේ වෙනස්කම් අනුමත වූයේ නැත', body: `${d.name}\nහේතුව: ${d.reason}\nපාරිභෝගිකයන්ට තවමත් පෙනෙන්නේ පැරණි තොරතුරු ය.` }),
    ta: (d) => ({ title: 'உங்கள் மாற்றங்கள் அங்கீகரிக்கப்படவில்லை', body: `${d.name}\nகாரணம்: ${d.reason}\nவாடிக்கையாளர்கள் பழைய விவரங்களையே பார்க்கிறார்கள்.` }),
  },
  [E.LowStock]: {
    en: (d) => ({ title: 'Stock is low', body: `${d.name}: ${d.left} left.` }),
    si: (d) => ({ title: 'තොගය අඩුයි', body: `${d.name}: ඉතිරිව ඇත්තේ ${d.left} කි.` }),
    ta: (d) => ({ title: 'இருப்பு குறைவாக உள்ளது', body: `${d.name}: ${d.left} மட்டுமே உள்ளது.` }),
  },
  [E.OrderPlaced]: {
    en: (d) => ({ title: 'We have your order', body: `Order ${d.number}, Rs. ${d.total}. Please pay before ${d.before}.` }),
    si: (d) => ({ title: 'ඔබේ ඇණවුම ලැබුණා', body: `ඇණවුම ${d.number}, රු. ${d.total}. කරුණාකර ${d.before} ට පෙර ගෙවන්න.` }),
    ta: (d) => ({ title: 'உங்கள் ஆர்டர் கிடைத்தது', body: `ஆர்டர் ${d.number}, ரூ. ${d.total}. ${d.before} க்கு முன் பணம் செலுத்தவும்.` }),
  },
  [E.OrderPaid]: {
    en: (d) => ({ title: 'Your payment is confirmed', body: `Order ${d.number}, Rs. ${d.total}. The shops now have your order.` }),
    si: (d) => ({ title: 'ඔබේ ගෙවීම තහවුරුයි', body: `ඇණවුම ${d.number}, රු. ${d.total}. දැන් සාප්පු වෙත ඔබේ ඇණවුම ලැබී ඇත.` }),
    ta: (d) => ({ title: 'உங்கள் கட்டணம் உறுதி செய்யப்பட்டது', body: `ஆர்டர் ${d.number}, ரூ. ${d.total}. கடைகளுக்கு உங்கள் ஆர்டர் கிடைத்துள்ளது.` }),
  },
  [E.OrderCancelled]: {
    en: (d) => ({ title: 'Your order is cancelled', body: `Order ${d.number}. ${why('en', d.reason)}` }),
    si: (d) => ({ title: 'ඔබේ ඇණවුම අවලංගුයි', body: `ඇණවුම ${d.number}. ${why('si', d.reason)}` }),
    ta: (d) => ({ title: 'உங்கள் ஆர்டர் ரத்து செய்யப்பட்டது', body: `ஆர்டர் ${d.number}. ${why('ta', d.reason)}` }),
  },
  [E.ParcelAccepted]: {
    en: (d) => ({ title: 'The shop accepted your order', body: `${d.shop} is preparing ${d.number}. Ready from ${d.ready}.` }),
    si: (d) => ({ title: 'සාප්පුව ඔබේ ඇණවුම භාරගත්තා', body: `${d.shop} විසින් ${d.number} සූදානම් කරමින් පවතී. ${d.ready} සිට සූදානම්.` }),
    ta: (d) => ({ title: 'கடை உங்கள் ஆர்டரை ஏற்றது', body: `${d.shop} ${d.number} ஐத் தயார் செய்கிறது. ${d.ready} முதல் தயார்.` }),
  },
  [E.ParcelReady]: {
    en: (d) => ({ title: 'Ready for pickup', body: `${d.number} is ready at ${d.place}. Show the code in your order to collect it.` }),
    si: (d) => ({ title: 'රැගෙන යාමට සූදානම්', body: `${d.number}, ${d.place} හි සූදානම්. ලබා ගැනීමට ඇණවුමේ ඇති කේතය පෙන්වන්න.` }),
    ta: (d) => ({ title: 'எடுத்துச் செல்லத் தயார்', body: `${d.number}, ${d.place} இல் தயாராக உள்ளது. பெற, ஆர்டரில் உள்ள குறியீட்டைக் காட்டவும்.` }),
  },
  [E.ParcelSent]: {
    en: (d) => ({ title: 'Your parcel is on the way', body: `${d.number} from ${d.shop}.${d.tracking ? ` ${d.courier}: ${d.tracking}` : ''}` }),
    si: (d) => ({ title: 'ඔබේ පාර්සලය එමින් පවතී', body: `${d.shop} වෙතින් ${d.number}.${d.tracking ? ` ${d.courier}: ${d.tracking}` : ''}` }),
    ta: (d) => ({ title: 'உங்கள் பொதி வந்துகொண்டிருக்கிறது', body: `${d.shop} இலிருந்து ${d.number}.${d.tracking ? ` ${d.courier}: ${d.tracking}` : ''}` }),
  },
  [E.ParcelFailed]: {
    en: (d) => ({ title: 'We could not deliver your parcel', body: `${d.number}. Reason: ${d.reason}\n${d.shop} will contact you.` }),
    si: (d) => ({ title: 'ඔබේ පාර්සලය භාර දීමට නොහැකි විය', body: `${d.number}. හේතුව: ${d.reason}\n${d.shop} ඔබව සම්බන්ධ කර ගනී.` }),
    ta: (d) => ({ title: 'உங்கள் பொதியை வழங்க முடியவில்லை', body: `${d.number}. காரணம்: ${d.reason}\n${d.shop} உங்களைத் தொடர்பு கொள்ளும்.` }),
  },
  [E.ParcelDelivered]: {
    en: (d) => ({ title: 'Your parcel is delivered', body: `${d.number} from ${d.shop}. If something is wrong, tell us before ${d.until}.` }),
    si: (d) => ({ title: 'ඔබේ පාර්සලය භාර දුන්නා', body: `${d.shop} වෙතින් ${d.number}. ගැටලුවක් ඇත්නම් ${d.until} ට පෙර දන්වන්න.` }),
    ta: (d) => ({ title: 'உங்கள் பொதி வழங்கப்பட்டது', body: `${d.shop} இலிருந்து ${d.number}. ஏதேனும் பிரச்சினை இருந்தால் ${d.until} க்கு முன் தெரிவிக்கவும்.` }),
  },
  [E.ParcelCancelled]: {
    en: (d) => ({ title: 'A parcel is cancelled', body: `${d.number} from ${d.shop}. ${why('en', d.reason)}\nWe will give back Rs. ${d.refund}.` }),
    si: (d) => ({ title: 'පාර්සලයක් අවලංගුයි', body: `${d.shop} වෙතින් ${d.number}. ${why('si', d.reason)}\nරු. ${d.refund} ආපසු දෙනු ලැබේ.` }),
    ta: (d) => ({ title: 'ஒரு பொதி ரத்து செய்யப்பட்டது', body: `${d.shop} இலிருந்து ${d.number}. ${why('ta', d.reason)}\nரூ. ${d.refund} திருப்பித் தரப்படும்.` }),
  },
  [E.CancelRefused]: {
    en: (d) => ({ title: 'The shop did not agree to cancel', body: `${d.number} from ${d.shop} continues. Reason: ${d.reason}` }),
    si: (d) => ({ title: 'අවලංගු කිරීමට සාප්පුව එකඟ වූයේ නැත', body: `${d.shop} වෙතින් ${d.number} දිගටම සිදු වේ. හේතුව: ${d.reason}` }),
    ta: (d) => ({ title: 'ரத்து செய்யக் கடை ஒப்புக்கொள்ளவில்லை', body: `${d.shop} இலிருந்து ${d.number} தொடர்கிறது. காரணம்: ${d.reason}` }),
  },
  [E.NewOrder]: {
    en: (d) => ({ title: 'New order', body: `${d.number}, Rs. ${d.total}. Please accept it before ${d.before}.` }),
    si: (d) => ({ title: 'නව ඇණවුමක්', body: `${d.number}, රු. ${d.total}. කරුණාකර ${d.before} ට පෙර භාරගන්න.` }),
    ta: (d) => ({ title: 'புதிய ஆர்டர்', body: `${d.number}, ரூ. ${d.total}. ${d.before} க்கு முன் ஏற்கவும்.` }),
  },
  [E.SaleCancelled]: {
    en: (d) => ({ title: 'An order is cancelled', body: `${d.number}. ${why('en', d.reason)}\nThe stock is back in your shop.` }),
    si: (d) => ({ title: 'ඇණවුමක් අවලංගුයි', body: `${d.number}. ${why('si', d.reason)}\nතොගය නැවත ඔබේ සාප්පුවට එකතු විය.` }),
    ta: (d) => ({ title: 'ஓர் ஆர்டர் ரத்து செய்யப்பட்டது', body: `${d.number}. ${why('ta', d.reason)}\nஇருப்பு மீண்டும் உங்கள் கடையில் சேர்க்கப்பட்டது.` }),
  },
  [E.CancelAsked]: {
    en: (d) => ({ title: 'A customer wants to cancel', body: `${d.number}. Reason: ${d.reason}\nPlease agree or refuse.` }),
    si: (d) => ({ title: 'පාරිභෝගිකයෙකුට අවලංගු කිරීමට අවශ්‍යයි', body: `${d.number}. හේතුව: ${d.reason}\nකරුණාකර එකඟ වන්න හෝ ප්‍රතික්ෂේප කරන්න.` }),
    ta: (d) => ({ title: 'வாடிக்கையாளர் ரத்து செய்ய விரும்புகிறார்', body: `${d.number}. காரணம்: ${d.reason}\nஒப்புக்கொள்ளவும் அல்லது மறுக்கவும்.` }),
  },
  [E.PaymentFailed]: {
    en: (d) => ({ title: 'The payment did not work', body: `Order ${d.number}. No money was taken. You can try again while we hold your products.` }),
    si: (d) => ({ title: 'ගෙවීම සාර්ථක වූයේ නැත', body: `ඇණවුම ${d.number}. මුදල් අය කර නැත. අප ඔබේ භාණ්ඩ රඳවා ගෙන සිටින තුරු නැවත උත්සාහ කළ හැක.` }),
    ta: (d) => ({ title: 'கட்டணம் வெற்றி பெறவில்லை', body: `ஆர்டர் ${d.number}. பணம் எடுக்கப்படவில்லை. உங்கள் பொருட்களை நாங்கள் ஒதுக்கி வைத்திருக்கும் வரை மீண்டும் முயலலாம்.` }),
  },
  [E.SlipRejected]: {
    en: (d) => ({ title: 'We could not accept your bank slip', body: `Order ${d.number}. Reason: ${d.reason}\nPlease send a new slip in 24 hours.` }),
    si: (d) => ({ title: 'ඔබේ බැංකු පත්‍රිකාව පිළිගැනීමට නොහැකි විය', body: `ඇණවුම ${d.number}. හේතුව: ${d.reason}\nකරුණාකර පැය 24ක් තුළ නව පත්‍රිකාවක් එවන්න.` }),
    ta: (d) => ({ title: 'உங்கள் வங்கிச் சீட்டை ஏற்க முடியவில்லை', body: `ஆர்டர் ${d.number}. காரணம்: ${d.reason}\n24 மணி நேரத்தில் புதிய சீட்டை அனுப்பவும்.` }),
  },
  [E.RefundNeedsAccount]: {
    en: (d) => ({ title: 'Where should we send your money?', body: `Refund ${d.number}, Rs. ${d.amount}. Please give us your bank account on ApePola.` }),
    si: (d) => ({ title: 'ඔබේ මුදල් යැවිය යුත්තේ කොහේටද?', body: `ආපසු ගෙවීම ${d.number}, රු. ${d.amount}. කරුණාකර අපේ පොළ හි ඔබේ බැංකු ගිණුම ලබා දෙන්න.` }),
    ta: (d) => ({ title: 'உங்கள் பணத்தை எங்கே அனுப்ப வேண்டும்?', body: `பணம் திரும்பல் ${d.number}, ரூ. ${d.amount}. ApePola இல் உங்கள் வங்கிக் கணக்கைத் தரவும்.` }),
  },
  [E.RefundPaid]: {
    en: (d) => ({ title: 'We sent your money back', body: `Refund ${d.number}, Rs. ${d.amount}, ${d.how === 'bank' ? 'to your bank account' : 'the same way you paid'}. The bank may need a few days.` }),
    si: (d) => ({ title: 'ඔබේ මුදල් ආපසු යැව්වා', body: `ආපසු ගෙවීම ${d.number}, රු. ${d.amount}, ${d.how === 'bank' ? 'ඔබේ බැංකු ගිණුමට' : 'ඔබ ගෙවූ ආකාරයටම'}. බැංකුවට දින කිහිපයක් ගත විය හැක.` }),
    ta: (d) => ({ title: 'உங்கள் பணத்தைத் திருப்பி அனுப்பினோம்', body: `பணம் திரும்பல் ${d.number}, ரூ. ${d.amount}, ${d.how === 'bank' ? 'உங்கள் வங்கிக் கணக்கிற்கு' : 'நீங்கள் செலுத்திய அதே வழியில்'}. வங்கிக்குச் சில நாட்கள் ஆகலாம்.` }),
  },
  [E.PayoutPaid]: {
    en: (d) => ({ title: 'Your money is on the way', body: `Payout ${d.number}, Rs. ${d.amount}. Bank reference ${d.reference}.` }),
    si: (d) => ({ title: 'ඔබේ මුදල් යැව්වා', body: `ගෙවීම ${d.number}, රු. ${d.amount}. බැංකු අංකය ${d.reference}.` }),
    ta: (d) => ({ title: 'உங்கள் பணம் அனுப்பப்பட்டது', body: `கொடுப்பனவு ${d.number}, ரூ. ${d.amount}. வங்கி எண் ${d.reference}.` }),
  },
  [E.PayoutRejected]: {
    en: (d) => ({ title: 'Your payout was not made', body: `Payout ${d.number}, Rs. ${d.amount}. Reason: ${d.reason}\nThe money is back in your balance.` }),
    si: (d) => ({ title: 'ඔබේ ගෙවීම සිදු කළේ නැත', body: `ගෙවීම ${d.number}, රු. ${d.amount}. හේතුව: ${d.reason}\nමුදල් නැවත ඔබේ ශේෂයට එකතු විය.` }),
    ta: (d) => ({ title: 'உங்கள் கொடுப்பனவு செய்யப்படவில்லை', body: `கொடுப்பனவு ${d.number}, ரூ. ${d.amount}. காரணம்: ${d.reason}\nபணம் மீண்டும் உங்கள் இருப்பில் உள்ளது.` }),
  },
  [E.PlanPaid]: {
    en: (d) => ({ title: 'Your Business plan is active', body: `It is paid until ${d.until}.` }),
    si: (d) => ({ title: 'ඔබේ Business සැලැස්ම සක්‍රියයි', body: `${d.until} දක්වා ගෙවා ඇත.` }),
    ta: (d) => ({ title: 'உங்கள் Business திட்டம் செயலில் உள்ளது', body: `${d.until} வரை செலுத்தப்பட்டுள்ளது.` }),
  },
  [E.PlanEnding]: {
    en: (d) => ({ title: 'Your Business plan ends soon', body: `It ends on ${d.until}. Pay for the next month to keep wholesale and more products.` }),
    si: (d) => ({ title: 'ඔබේ Business සැලැස්ම ඉක්මනින් අවසන් වේ', body: `එය ${d.until} දින අවසන් වේ. තොග වෙළඳාම සහ වැඩි භාණ්ඩ තබා ගැනීමට ඊළඟ මාසයට ගෙවන්න.` }),
    ta: (d) => ({ title: 'உங்கள் Business திட்டம் விரைவில் முடிகிறது', body: `${d.until} அன்று முடிகிறது. மொத்த விற்பனையையும் கூடுதல் பொருட்களையும் தொடர அடுத்த மாதத்திற்குச் செலுத்தவும்.` }),
  },
  [E.PlanEnded]: {
    en: (d) => ({ title: 'You are on the Standard plan now', body: `It allows ${d.limit} active products.${d.hidden === '0' ? '' : ` We hid ${d.hidden}. Your best sellers stay. You can choose others.`}` }),
    si: (d) => ({ title: 'ඔබ දැන් Standard සැලැස්මේ', body: `එයින් සක්‍රිය භාණ්ඩ ${d.limit} ක් තැබිය හැක.${d.hidden === '0' ? '' : ` අපි ${d.hidden} ක් සැඟවූවා. වැඩියෙන්ම අලෙවි වන භාණ්ඩ ඉතිරි වේ. ඔබට වෙනත් ඒවා තෝරා ගත හැක.`}` }),
    ta: (d) => ({ title: 'நீங்கள் இப்போது Standard திட்டத்தில்', body: `${d.limit} பொருட்களைச் செயலில் வைக்கலாம்.${d.hidden === '0' ? '' : ` ${d.hidden} ஐ மறைத்தோம். அதிகம் விற்பவை தொடரும். நீங்கள் வேறு தேர்வு செய்யலாம்.`}` }),
  },
  [E.FinanceAlert]: {
    en: (d) => ({ title: 'Please check a payment', body: `${d.reference}, Rs. ${d.amount}. ${alerts[d.kind]?.en ?? ''}` }),
    si: (d) => ({ title: 'කරුණාකර ගෙවීමක් පරීක්ෂා කරන්න', body: `${d.reference}, රු. ${d.amount}. ${alerts[d.kind]?.si ?? ''}` }),
    ta: (d) => ({ title: 'ஒரு கட்டணத்தைச் சரிபார்க்கவும்', body: `${d.reference}, ரூ. ${d.amount}. ${alerts[d.kind]?.ta ?? ''}` }),
  },
  [E.Opportunity]: {
    en: (d) => ({ title: 'New business opportunity', body: `${word('type', d.type, 'en')}${d.verified ? ' (verified)' : ''} is looking for: ${d.item}\n${d.quantity} ${word('unit', d.unit, 'en')}, ${word('often', d.frequency, 'en')}\nCategory: ${d.categoryEn}\nDelivery to: ${d.districtEn}\nOpen your opportunities on ApePola to start a chat.` }),
    si: (d) => ({ title: 'නව ව්‍යාපාරික අවස්ථාවක්', body: `${word('type', d.type, 'si')}${d.verified ? ' (තහවුරු කළ)' : ''} සොයන්නේ: ${d.item}\n${d.quantity} ${word('unit', d.unit, 'si')}, ${word('often', d.frequency, 'si')}\nවර්ගය: ${d.categorySi}\nබෙදා හැරීම: ${d.districtSi}\nකතාබහ ආරම්භ කිරීමට අපේ පොළ හි ඔබේ අවස්ථා විවෘත කරන්න.` }),
    ta: (d) => ({ title: 'புதிய வணிக வாய்ப்பு', body: `${word('type', d.type, 'ta')}${d.verified ? ' (சரிபார்க்கப்பட்டது)' : ''} தேடுவது: ${d.item}\n${d.quantity} ${word('unit', d.unit, 'ta')}, ${word('often', d.frequency, 'ta')}\nவகை: ${d.categoryTa}\nவிநியோகம்: ${d.districtTa}\nஅரட்டையைத் தொடங்க ApePola இல் உங்கள் வாய்ப்புகளைத் திறக்கவும்.` }),
  },
  [E.BusinessMessage]: {
    en: (d) => ({ title: `New message from ${d.from}`, body: 'Open your business messages on ApePola to read it.' }),
    si: (d) => ({ title: `${d.from} වෙතින් නව පණිවිඩයක්`, body: 'කියවීමට අපේ පොළ හි ඔබේ ව්‍යාපාරික පණිවිඩ විවෘත කරන්න.' }),
    ta: (d) => ({ title: `${d.from} இடமிருந்து புதிய செய்தி`, body: 'படிக்க ApePola இல் உங்கள் வணிகச் செய்திகளைத் திறக்கவும்.' }),
  },
  [E.NewInquiry]: {
    en: (d) => ({ title: `${d.from} asks for a price`, body: `Product: ${d.item}\nYou can send a quotation in the chat.` }),
    si: (d) => ({ title: `${d.from} මිලක් අසයි`, body: `භාණ්ඩය: ${d.item}\nඔබට කතාබහ තුළ මිල ගණන් යැවිය හැක.` }),
    ta: (d) => ({ title: `${d.from} விலை கேட்கிறது`, body: `பொருள்: ${d.item}\nஅரட்டையில் விலைப்புள்ளி அனுப்பலாம்.` }),
  },
  [E.NewQuotation]: {
    en: (d) => ({ title: `New quotation from ${d.from}`, body: `${d.number}, Rs. ${d.total}. You can accept it, decline it or ask for changes.` }),
    si: (d) => ({ title: `${d.from} වෙතින් නව මිල ගණන්`, body: `${d.number}, රු. ${d.total}. ඔබට එය පිළිගැනීමට, ප්‍රතික්ෂේප කිරීමට හෝ වෙනස්කම් ඉල්ලීමට හැක.` }),
    ta: (d) => ({ title: `${d.from} இடமிருந்து புதிய விலைப்புள்ளி`, body: `${d.number}, ரூ. ${d.total}. ஏற்கலாம், நிராகரிக்கலாம் அல்லது மாற்றங்களைக் கேட்கலாம்.` }),
  },
  [E.QuotationAccepted]: {
    en: (d) => ({ title: `${d.from} accepted your quotation`, body: `${d.number}. The new wholesale order is ${d.order}.` }),
    si: (d) => ({ title: `${d.from} ඔබේ මිල ගණන් පිළිගත්තා`, body: `${d.number}. නව තොග ඇණවුම ${d.order}.` }),
    ta: (d) => ({ title: `${d.from} உங்கள் விலைப்புள்ளியை ஏற்றது`, body: `${d.number}. புதிய மொத்த ஆர்டர் ${d.order}.` }),
  },
  [E.QuotationDeclined]: {
    en: (d) => ({ title: `${d.from} declined your quotation`, body: `${d.number}. You can send a new one in the chat.` }),
    si: (d) => ({ title: `${d.from} ඔබේ මිල ගණන් ප්‍රතික්ෂේප කළා`, body: `${d.number}. ඔබට කතාබහ තුළ නව එකක් යැවිය හැක.` }),
    ta: (d) => ({ title: `${d.from} உங்கள் விலைப்புள்ளியை நிராகரித்தது`, body: `${d.number}. அரட்டையில் புதியதை அனுப்பலாம்.` }),
  },
  [E.QuotationChanges]: {
    en: (d) => ({ title: `${d.from} asks for changes`, body: `Quotation ${d.number}. Read the message, then send a new quotation.` }),
    si: (d) => ({ title: `${d.from} වෙනස්කම් ඉල්ලයි`, body: `මිල ගණන් ${d.number}. පණිවිඩය කියවා නව මිල ගණන් එවන්න.` }),
    ta: (d) => ({ title: `${d.from} மாற்றங்களைக் கேட்கிறது`, body: `விலைப்புள்ளி ${d.number}. செய்தியைப் படித்து புதியதை அனுப்பவும்.` }),
  },
  [E.WholesaleStatus]: {
    en: (d) => ({ title: `Wholesale order ${d.number}`, body: `New status: ${word('step', d.status, 'en')}` }),
    si: (d) => ({ title: `තොග ඇණවුම ${d.number}`, body: `නව තත්ත්වය: ${word('step', d.status, 'si')}` }),
    ta: (d) => ({ title: `மொத்த ஆர்டர் ${d.number}`, body: `புதிய நிலை: ${word('step', d.status, 'ta')}` }),
  },
  [E.BusinessReported]: {
    en: (d) => ({ title: 'A business was reported', body: `${d.name}. Please look at the business reports.` }),
    si: (d) => ({ title: 'ව්‍යාපාරයක් වාර්තා කර ඇත', body: `${d.name}. කරුණාකර ව්‍යාපාරික වාර්තා බලන්න.` }),
    ta: (d) => ({ title: 'ஒரு வணிகம் புகாரளிக்கப்பட்டது', body: `${d.name}. வணிகப் புகார்களைப் பார்க்கவும்.` }),
  },
  [E.CustomPaid]: {
    en: (d) => ({ title: `Custom order ${d.number} is paid`, body: `Products: Rs. ${d.total}. You can start now.` }),
    si: (d) => ({ title: `විශේෂ ඇණවුම ${d.number} ගෙවා ඇත`, body: `භාණ්ඩ: රු. ${d.total}. ඔබට දැන් ආරම්භ කළ හැක.` }),
    ta: (d) => ({ title: `சிறப்பு ஆர்டர் ${d.number} பணம் செலுத்தப்பட்டது`, body: `பொருட்கள்: ரூ. ${d.total}. இப்போது தொடங்கலாம்.` }),
  },
  [E.CustomUpdate]: {
    en: (d) => ({ title: `Custom order request ${d.number}`, body: word('custom', d.step, 'en') + (d.text ? `\n${d.text}` : '') }),
    si: (d) => ({ title: `විශේෂ ඇණවුම් ඉල්ලීම ${d.number}`, body: word('custom', d.step, 'si') + (d.text ? `\n${d.text}` : '') }),
    ta: (d) => ({ title: `சிறப்பு ஆர்டர் கோரிக்கை ${d.number}`, body: word('custom', d.step, 'ta') + (d.text ? `\n${d.text}` : '') }),
  },
  [E.ReturnAsked]: {
    en: (d) => ({ title: `Return request ${d.number}`, body: `${d.item}\nPlease answer before ${d.before}. After that, our support team decides.` }),
    si: (d) => ({ title: `ආපසු දීමේ ඉල්ලීම ${d.number}`, body: `${d.item}\nකරුණාකර ${d.before} ට පෙර පිළිතුරු දෙන්න. ඉන්පසු අපගේ සහාය කණ්ඩායම තීරණය කරයි.` }),
    ta: (d) => ({ title: `திருப்பித் தரும் கோரிக்கை ${d.number}`, body: `${d.item}\n${d.before} க்கு முன் பதிலளிக்கவும். அதன் பின் எங்கள் உதவிக் குழு முடிவு செய்யும்.` }),
  },
  [E.ReturnUpdate]: {
    en: (d) => ({ title: `News about return ${d.number}`, body: word('return', d.step, 'en') + (d.text ? `\n${d.text}` : '') }),
    si: (d) => ({ title: `ආපසු දීම ${d.number} ගැන පුවතක්`, body: word('return', d.step, 'si') + (d.text ? `\n${d.text}` : '') }),
    ta: (d) => ({ title: `திருப்பித் தருதல் ${d.number} பற்றிய செய்தி`, body: word('return', d.step, 'ta') + (d.text ? `\n${d.text}` : '') }),
  },
  [E.ReturnForSupport]: {
    en: (d) => ({ title: `Return ${d.number} needs a decision`, body: 'The customer and the shop did not agree, or an answer is missing.' }),
    si: (d) => ({ title: `ආපසු දීම ${d.number} සඳහා තීරණයක් අවශ්‍යයි`, body: 'පාරිභෝගිකයා සහ සාප්පුව එකඟ වූයේ නැත, නැතහොත් පිළිතුරක් නැත.' }),
    ta: (d) => ({ title: `திருப்பித் தருதல் ${d.number} க்கு முடிவு தேவை`, body: 'வாடிக்கையாளரும் கடையும் உடன்படவில்லை, அல்லது பதில் இல்லை.' }),
  },
  [E.ReviewHidden]: {
    en: (d) => ({ title: 'Your review was removed', body: `${d.about}\n${why('en', d.reason)}` }),
    si: (d) => ({ title: 'ඔබේ සමාලෝචනය ඉවත් කළා', body: `${d.about}\n${why('si', d.reason)}` }),
    ta: (d) => ({ title: 'உங்கள் மதிப்புரை நீக்கப்பட்டது', body: `${d.about}\n${why('ta', d.reason)}` }),
  },
  [E.TicketReply]: {
    en: (d) => ({ title: `Answer to your ticket ${d.number}`, body: `${d.subject}\nPlease read the answer in your account.` }),
    si: (d) => ({ title: `ඔබේ සහාය ඉල්ලීම ${d.number} සඳහා පිළිතුර`, body: `${d.subject}\nකරුණාකර ඔබේ ගිණුමේ පිළිතුර කියවන්න.` }),
    ta: (d) => ({ title: `உங்கள் உதவிக் கோரிக்கை ${d.number} க்கு பதில்`, body: `${d.subject}\nஉங்கள் கணக்கில் பதிலைப் படிக்கவும்.` }),
  },
  [E.NewTicket]: {
    en: (d) => ({ title: `Support ticket ${d.number}`, body: d.subject }),
    si: (d) => ({ title: `සහාය ඉල්ලීම ${d.number}`, body: d.subject }),
    ta: (d) => ({ title: `உதவிக் கோரிக்கை ${d.number}`, body: d.subject }),
  },
};
export const messageText = (event: E, lang: Lang, data: Data) => texts[event][lang](data);

/** Notify.lk asks for the brand name in every code message. */
export const codeText = (lang: Lang, code: string) =>
  ({ en: `Use the code ${code} for your ApePola account. It works for 10 minutes. Never share it.`, si: `ඔබේ ApePola ගිණුමේ කේතය ${code}. විනාඩි 10ක් වලංගුයි. කිසිවෙකුට නොදෙන්න.`, ta: `உங்கள் ApePola குறியீடு ${code}. 10 நிமிடங்கள் செல்லும். யாருடனும் பகிர வேண்டாம்.` })[lang];
export const codeSubject = (lang: Lang) => ({ en: 'Your ApePola code', si: 'ඔබේ ApePola කේතය', ta: 'உங்கள் ApePola குறியீடு' })[lang];
