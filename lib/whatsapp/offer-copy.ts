import type { Language } from '@/lib/translations';

export const WHATSAPP_OFFER_COPY: Record<Language, {
  eyebrow: string;
  title: string;
  description: string;
  savedTickets: string;
  previewLabel: string;
  previewDraw: string;
  previewVerified: string;
  previewNumber: string;
  previewTicket: string;
  previewPdf: string;
  previewNote: string;
  cta: string;
  dismiss: string;
  close: string;
  note: string;
  offerBadge: string;
  offerPrice: string;
  offerOriginalPrice: string;
  offerPeriod: string;
}> = {
  en: {
    eyebrow: 'KeralaDraws WhatsApp alerts',
    title: 'Never miss an official result',
    description: 'Get the official result PDF on WhatsApp after it is verified.',
    savedTickets: 'Save your tickets on KeralaDraws and we’ll check them against published results.',
    previewLabel: 'Example WhatsApp result alert',
    previewDraw: 'Karunya Plus · [draw number]',
    previewVerified: 'Official result verified',
    previewNumber: '1st prize · [winning number]',
    previewTicket: 'Your saved tickets are checked',
    previewPdf: 'Official result PDF',
    previewNote: 'Sample preview. Draw details and ticket matches vary.',
    cta: 'See WhatsApp plans',
    dismiss: 'Not now',
    close: 'Close subscription offer',
    note: 'Independent information service, not affiliated with Kerala State Lotteries. Ticket checks are for reference; verify results with the official gazette.',
    offerBadge: 'New Year Offer',
    offerPrice: '₹50',
    offerOriginalPrice: '₹199',
    offerPeriod: 'per month',
  },
  ml: {
    eyebrow: 'KeralaDraws WhatsApp അറിയിപ്പുകൾ',
    title: 'ഔദ്യോഗിക ഫലങ്ങൾ ഇനി നഷ്ടമാകരുത്',
    description: 'പരിശോധിച്ച് സ്ഥിരീകരിച്ച ഔദ്യോഗിക ഫല PDF WhatsApp-ൽ ലഭിക്കും.',
    savedTickets: 'പ്രസിദ്ധീകരിച്ച ഫലങ്ങളുമായി പരിശോധിക്കാൻ നിങ്ങളുടെ ടിക്കറ്റുകൾ KeralaDraws-ൽ സേവ് ചെയ്യൂ.',
    previewLabel: 'WhatsApp ഫല സന്ദേശത്തിന്റെ മാതൃക',
    previewDraw: 'കരുണ്യ പ്ലസ് · [നറുക്കെടുപ്പ് നമ്പർ]',
    previewVerified: 'ഔദ്യോഗിക ഫലം സ്ഥിരീകരിച്ചു',
    previewNumber: 'ഒന്നാം സമ്മാനം · [വിജയിച്ച നമ്പർ]',
    previewTicket: 'നിങ്ങളുടെ സേവ് ചെയ്ത ടിക്കറ്റുകൾ പരിശോധിക്കും',
    previewPdf: 'ഔദ്യോഗിക ഫല PDF',
    previewNote: 'ഇത് ഒരു മാതൃകയാണ്. നറുക്കെടുപ്പ് വിവരങ്ങളും ടിക്കറ്റ് പൊരുത്തവും മാറാം.',
    cta: 'WhatsApp പ്ലാനുകൾ കാണുക',
    dismiss: 'ഇപ്പോൾ വേണ്ട',
    close: 'സബ്സ്ക്രിപ്ഷൻ ഓഫർ അടയ്ക്കുക',
    note: 'കേരള സംസ്ഥാന ഭാഗ്യക്കുറി വകുപ്പുമായി ബന്ധമില്ലാത്ത സ്വതന്ത്ര വിവര സേവനം. ടിക്കറ്റ് പരിശോധന വിവരങ്ങൾക്കായി മാത്രം; ഔദ്യോഗിക ഗസറ്റിൽ ഫലം ഉറപ്പാക്കുക.',
    offerBadge: 'പുതുവത്സര ഓഫർ',
    offerPrice: '₹50',
    offerOriginalPrice: '₹199',
    offerPeriod: 'പ്രതിമാസം',
  },
  ta: {
    eyebrow: 'KeralaDraws WhatsApp அறிவிப்புகள்',
    title: 'அதிகாரப்பூர்வ முடிவைத் தவறவிடாதீர்கள்',
    description: 'சரிபார்க்கப்பட்ட பிறகு அதிகாரப்பூர்வ முடிவு PDF WhatsApp-ல் கிடைக்கும்.',
    savedTickets: 'வெளியிடப்பட்ட முடிவுகளுடன் சரிபார்க்க உங்கள் சீட்டுகளை KeralaDraws-ல் சேமிக்கவும்.',
    previewLabel: 'WhatsApp முடிவு செய்தி மாதிரி',
    previewDraw: 'கருண்யா பிளஸ் · [குலுக்கல் எண்]',
    previewVerified: 'அதிகாரப்பூர்வ முடிவு சரிபார்க்கப்பட்டது',
    previewNumber: 'முதல் பரிசு · [வெற்றி எண்]',
    previewTicket: 'நீங்கள் சேமித்த சீட்டுகள் சரிபார்க்கப்படும்',
    previewPdf: 'அதிகாரப்பூர்வ முடிவு PDF',
    previewNote: 'இது மாதிரி காட்சி. குலுக்கல் விவரங்களும் சீட்டு பொருத்தங்களும் மாறலாம்.',
    cta: 'WhatsApp திட்டங்களைப் பார்க்கவும்',
    dismiss: 'இப்போது வேண்டாம்',
    close: 'சந்தா சலுகையை மூடு',
    note: 'கேரள மாநில லாட்டரியுடன் இணைக்கப்படாத சுயாதீன தகவல் சேவை. சீட்டு சரிபார்ப்பு தகவலுக்காக மட்டுமே; அதிகாரப்பூர்வ அரசிதழில் முடிவை உறுதிப்படுத்தவும்.',
    offerBadge: 'புத்தாண்டு சலுகை',
    offerPrice: '₹50',
    offerOriginalPrice: '₹199',
    offerPeriod: 'மாதத்திற்கு',
  },
  hi: {
    eyebrow: 'KeralaDraws WhatsApp अलर्ट',
    title: 'आधिकारिक नतीजा देखना न भूलें',
    description: 'सत्यापन के बाद आधिकारिक नतीजे की PDF WhatsApp पर पाएँ।',
    savedTickets: 'प्रकाशित नतीजों से जाँच के लिए अपने टिकट KeralaDraws पर सेव करें।',
    previewLabel: 'WhatsApp नतीजे के संदेश का नमूना',
    previewDraw: 'करुण्या प्लस · [ड्रॉ नंबर]',
    previewVerified: 'आधिकारिक नतीजे की पुष्टि हुई',
    previewNumber: 'पहला इनाम · [विजेता नंबर]',
    previewTicket: 'आपके सेव किए टिकट जाँचे जाएँगे',
    previewPdf: 'आधिकारिक नतीजे की PDF',
    previewNote: 'यह नमूना है। ड्रॉ की जानकारी और टिकट मिलान अलग-अलग हो सकते हैं।',
    cta: 'WhatsApp प्लान देखें',
    dismiss: 'अभी नहीं',
    close: 'सब्सक्रिप्शन ऑफ़र बंद करें',
    note: 'यह केरल राज्य लॉटरी से संबद्ध नहीं, स्वतंत्र सूचना सेवा है। टिकट जाँच केवल जानकारी के लिए है; आधिकारिक गजट में नतीजे की पुष्टि करें।',
    offerBadge: 'नए साल का ऑफ़र',
    offerPrice: '₹50',
    offerOriginalPrice: '₹199',
    offerPeriod: 'प्रति माह',
  },
};

export interface WhatsAppAlertCardCopy {
  eyebrow: string;
  title: string;
  description: string;
  cta: string;
  note: string;
  sampleBadge?: string;
}

export const WHATSAPP_CARD_COPY: Record<Language, WhatsAppAlertCardCopy> = {
  en: {
    eyebrow: 'Official WhatsApp Result Alerts',
    title: 'Never miss an official result on WhatsApp',
    description: 'Get the official verified Kerala lottery result PDF on WhatsApp and automatic checks for your saved tickets against every published draw.',
    cta: 'Get WhatsApp Alerts',
    note: 'Independent informational service. Official results are verified against the Kerala Government Gazette.',
    sampleBadge: 'Sample',
  },
  ml: {
    eyebrow: 'ഔദ്യോഗിക WhatsApp ഫല അറിയിപ്പുകൾ',
    title: 'ഔദ്യോഗിക ഫലങ്ങൾ WhatsApp-ൽ തത്സമയം നേടൂ',
    description: 'സ്ഥിരീകരിച്ച കേരള ലോട്ടറി ഫല PDF WhatsApp-ൽ ലഭ്യമാക്കൂ, ഒപ്പം നിങ്ങൾ സേവ് ചെയ്ത ടിക്കറ്റുകൾ ഓരോ നറുക്കെടുപ്പിലും തനിയെ പരിശോധിക്കൂ.',
    cta: 'WhatsApp അലേർട്ടുകൾ നേടൂ',
    note: 'സ്വതന്ത്ര വിവര സേവനം. ഔദ്യോഗിക ഫലങ്ങൾ കേരള സർക്കാർ ഗസറ്റുമായി ഒത്തുനോക്കി ഉറപ്പുവരുത്തുന്നു.',
    sampleBadge: 'മാതൃക',
  },
  ta: {
    eyebrow: 'அதிகாரப்பூர்வ WhatsApp முடிவு அறிவிப்புகள்',
    title: 'அதிகாரப்பூர்வ முடிவுகளை WhatsApp-ல் தவறவிடாதீர்கள்',
    description: 'சரிபார்க்கப்பட்ட கேரளா லாட்டரி முடிவு PDF-ஐ WhatsApp-ல் பெறுங்கள், மேலும் நீங்கள் சேமித்த சீட்டுகள் ஒவ்வொரு குலுக்கலிலும் தானாகவே சரிபார்க்கப்படும்.',
    cta: 'WhatsApp எச்சரிக்கைகளைப் பெறுங்கள்',
    note: 'சுயாதீன தகவல் சேவை. அதிகாரப்பூர்வ முடிவுகள் கேரள அரசிதழுடன் சரிபார்க்கப்படுகின்றன.',
    sampleBadge: 'மாதிரி',
  },
  hi: {
    eyebrow: 'आधिकारिक WhatsApp परिणाम अलर्ट',
    title: 'आधिकारिक परिणाम WhatsApp पर कभी न भूलें',
    description: 'सत्यापित केरल लॉटरी परिणाम PDF सीधे WhatsApp पर पाएँ, और प्रकाशित ड्रॉ के साथ अपने सेव किए गए टिकटों की स्वचालित जाँच पाएँ।',
    cta: 'WhatsApp अलर्ट प्राप्त करें',
    note: 'स्वतंत्र सूचना सेवा। आधिकारिक परिणामों की पुष्टि केरल सरकार के राजपत्र से की जाती है।',
    sampleBadge: 'नमूना',
  },
};

export const WHATSAPP_CHECKER_PROMPT_COPY: Record<Language, {
  eyebrow: string;
  title: string;
  description: string;
  cta: string;
  note: string;
}> = {
  en: {
    eyebrow: 'Automatic Ticket Checking on WhatsApp',
    title: 'Get future draw results & saved ticket checks on WhatsApp',
    description: 'Subscribe to receive the official result PDF on WhatsApp as soon as it is published. Save your tickets on KeralaDraws and we’ll check them against published results automatically.',
    cta: 'Get WhatsApp Alerts',
    note: 'Independent informational service. Ticket checks are for reference; verify results with the official gazette.',
  },
  ml: {
    eyebrow: 'WhatsApp-ൽ ഓട്ടോമാറ്റിക് ടിക്കറ്റ് പരിശോധന',
    title: 'ഭാവിയിലെ ഫലങ്ങളും സേവ് ചെയ്ത ടിക്കറ്റ് പരിശോധനയും WhatsApp-ൽ',
    description: 'ഔദ്യോഗിക ഫലം പ്രസിദ്ധീകരിക്കുമ്പോൾ തന്നെ PDF WhatsApp-ൽ ലഭിക്കാൻ സബ്സ്ക്രൈബ് ചെയ്യൂ. ടിക്കറ്റുകൾ സേവ് ചെയ്താൽ പ്രസിദ്ധീകരിച്ച ഫലങ്ങളുമായി തനിയെ പരിശോധിക്കും.',
    cta: 'WhatsApp അലേർട്ടുകൾ നേടൂ',
    note: 'സ്വതന്ത്ര വിവര സേവനം. ടിക്കറ്റ് പരിശോധന റഫറൻസിനായി മാത്രം; ഔദ്യോഗിക ഗസറ്റിൽ ഫലം ഉറപ്പാക്കുക.',
  },
  ta: {
    eyebrow: 'WhatsApp-ல் தானியங்கி சீட்டு சரிபார்ப்பு',
    title: 'எதிர்கால முடிவுகள் & சேமித்த சீட்டு சரிபார்ப்புகள் WhatsApp-ல்',
    description: 'அதிகாரப்பூர்வ முடிவு வெளியானதும் PDF-ஐ WhatsApp-ல் பெற சந்தா செலுத்துங்கள். உங்கள் சீட்டுகளை KeralaDraws-ல் சேமிக்கவும், வெளியிடப்பட்ட முடிவுகளுடன் தானாகவே சரிபார்ப்போம்.',
    cta: 'WhatsApp எச்சரிக்கைகளைப் பெறுங்கள்',
    note: 'சுயாதீன தகவல் சேவை. சீட்டு சரிபார்ப்பு குறிப்புக்காக மட்டுமே; அதிகாரப்பூர்வ அரசிதழில் முடிவை உறுதிப்படுத்தவும்.',
  },
  hi: {
    eyebrow: 'WhatsApp पर स्वचालित टिकट जाँच',
    title: 'भविष्य के परिणाम और सेव किए गए टिकटों की जाँच WhatsApp पर',
    description: 'आधिकारिक परिणाम प्रकाशित होते ही PDF WhatsApp पर पाने के लिए सदस्यता लें। अपने टिकट KeralaDraws पर सेव करें और हम प्रकाशित परिणामों से उनकी स्वचालित जाँच करेंगे।',
    cta: 'WhatsApp अलर्ट प्राप्त करें',
    note: 'स्वतंत्र सूचना सेवा। टिकट जाँच केवल संदर्भ के लिए है; आधिकारिक राजपत्र से पुष्टि करें।',
  },
};

export const WHATSAPP_WELCOME_COPY: Record<Language, {
  eyebrow: string;
  title: string;
  description: string;
  setupTitle: string;
  setupBody: string;
  setupCta: string;
  homeCta: string;
  pending: string;
}> = {
  en: {
    eyebrow: 'KeralaDraws WhatsApp alerts',
    title: 'Your payment authorization was received',
    description: 'Razorpay has received your recurring payment mandate. Your WhatsApp alerts will activate after Razorpay confirms the subscription.',
    setupTitle: 'Save your tickets to get them checked',
    setupBody: 'Add your tickets in My Tickets on this same browser. When an official result is verified, we’ll send the result PDF and check your saved tickets against it.',
    setupCta: 'Save tickets in My Tickets',
    homeCta: 'Return to today’s results',
    pending: 'If Razorpay is still processing your authorization, this page is safe to revisit. No ticket or payment details are shown here.',
  },
  ml: {
    eyebrow: 'KeralaDraws WhatsApp അറിയിപ്പുകൾ',
    title: 'പേയ്മെന്റ് അനുമതി ലഭിച്ചു',
    description: 'നിങ്ങളുടെ ആവർത്തിച്ചുള്ള പേയ്മെന്റ് മാൻഡേറ്റ് Razorpay സ്വീകരിച്ചു. സബ്സ്ക്രിപ്ഷൻ Razorpay സ്ഥിരീകരിച്ച ശേഷം WhatsApp അറിയിപ്പുകൾ സജീവമാകും.',
    setupTitle: 'പരിശോധനയ്ക്കായി ടിക്കറ്റുകൾ സേവ് ചെയ്യൂ',
    setupBody: 'ഈ ബ്രൗസറിലെ My Tickets-ൽ ടിക്കറ്റുകൾ ചേർക്കുക. ഔദ്യോഗിക ഫലം സ്ഥിരീകരിച്ചാൽ, ഫല PDF അയച്ച് സേവ് ചെയ്ത ടിക്കറ്റുകൾ പരിശോധിക്കും.',
    setupCta: 'My Tickets-ൽ ടിക്കറ്റുകൾ സേവ് ചെയ്യുക',
    homeCta: 'ഇന്നത്തെ ഫലങ്ങളിലേക്ക് മടങ്ങുക',
    pending: 'Razorpay അനുമതി പരിശോധിച്ചുകൊണ്ടിരിക്കുകയാണെങ്കിൽ, ഈ പേജ് വീണ്ടും തുറക്കാം. പേയ്മെന്റ് വിവരങ്ങൾ ഇവിടെ കാണിക്കില്ല.',
  },
  ta: {
    eyebrow: 'KeralaDraws WhatsApp அறிவிப்புகள்',
    title: 'உங்கள் கட்டண அனுமதி பெறப்பட்டது',
    description: 'உங்கள் தொடர்ச்சியான கட்டண ஆணையை Razorpay பெற்றுள்ளது. Razorpay சந்தாவை உறுதிப்படுத்திய பிறகு WhatsApp அறிவிப்புகள் செயல்படும்.',
    setupTitle: 'சரிபார்ப்புக்காக உங்கள் சீட்டுகளைச் சேமிக்கவும்',
    setupBody: 'இதே உலாவியில் உள்ள My Tickets பகுதியில் சீட்டுகளைச் சேர்க்கவும். அதிகாரப்பூர்வ முடிவு சரிபார்க்கப்பட்டதும், முடிவு PDF-ஐ அனுப்பி சேமித்த சீட்டுகளைச் சரிபார்ப்போம்.',
    setupCta: 'My Tickets-ல் சீட்டுகளைச் சேமிக்கவும்',
    homeCta: 'இன்றைய முடிவுகளுக்குத் திரும்பவும்',
    pending: 'Razorpay இன்னும் அனுமதியைச் செயலாக்கினால், இந்தப் பக்கத்தை மீண்டும் திறக்கலாம். கட்டண விவரங்கள் இங்கு காட்டப்படாது.',
  },
  hi: {
    eyebrow: 'KeralaDraws WhatsApp अलर्ट',
    title: 'आपकी भुगतान अनुमति मिल गई है',
    description: 'Razorpay को आपका आवर्ती भुगतान मैंडेट मिल गया है। Razorpay द्वारा सदस्यता की पुष्टि के बाद WhatsApp अलर्ट सक्रिय होंगे।',
    setupTitle: 'जाँच के लिए अपने टिकट सेव करें',
    setupBody: 'इसी ब्राउज़र में My Tickets पर अपने टिकट जोड़ें। आधिकारिक नतीजा सत्यापित होने पर हम PDF भेजेंगे और आपके सेव किए टिकटों की जाँच करेंगे।',
    setupCta: 'My Tickets में टिकट सेव करें',
    homeCta: 'आज के नतीजों पर लौटें',
    pending: 'अगर Razorpay अभी अनुमति की पुष्टि कर रहा है, तो यह पेज बाद में फिर खोलें। यहाँ भुगतान की जानकारी नहीं दिखाई जाती।',
  },
};

