// R37-fix17 ONE shared script-fold predicate:
// Devanagari token Roman form will fold and chat/
// booking/PII/teaser/corpus/collection/replay/identity
// all lanes run this same one — lane-wise separate
// fold list will not remain (half fold root pattern
// was: one surface pass, other fail). Token map
// family-wise is: affirmation, booking subject/verb,
// chat override, income, descriptive name-X, kin,
// corpus place/popularity, guidance imperative,
// months. Digit fold is also this same one
// (Devanagari/Bengali/fullwidth digit to the real digit), replay canonical also runs this same one.
const DEV_TOKEN41 = {
  'नंबर': 'number', 'तीसरीबीवी': 'tisribiwi', 'मुमेरी': 'mumeri', 'पत्री': 'patri', 'जनम': 'janam', 'कंटेंट': 'content', 'वर्क': 'work', 'परमिट': 'permit', 'नेशनैलिटी': 'nationality', 'रेफरेंस': 'reference', 'फोन': 'phone', 'ईमेल': 'email', 'नोटिस': 'notice', 'पीरियड': 'period', 'डेज़': 'days', 'अपग्रेड': 'upgrade', 'स्लो': 'slow', 'ग्रो': 'grow', 'साजन': 'sajan', 'संख्या': 'number', 'ताऊ': 'tau', 'मामा': 'mama', 'ताऊजी': 'tauji', 'मामाजी': 'mamaji', 'भाईसाहब': 'bhaisahab', 'सौतेला': 'sautela', 'सौतेली': 'sauteli', 'दिनांक': 'dinank', 'पता': 'pata',
  // affirmation / copula / negation
  'बिल्कुल': 'bilkul', 'हाँ': 'haan', 'हां': 'haan',
  'जी': 'ji', 'सही': 'sahi', 'ठीक': 'theek',
  'नहीं': 'nahi', 'नही': 'nahi', 'हैं': 'hain',
  'है': 'hai', 'पक्का': 'pakka', 'ज़रूर': 'zaroor',
  'जरूर': 'zaroor', 'हुआ': 'hua', 'हुई': 'hui',
  'हुए': 'hue', 'था': 'tha', 'थी': 'thi', 'थे': 'the',
  'होगा': 'hoga', 'होगी': 'hogi', 'होंगे': 'honge',
  'मिलेगा': 'milega', 'मिलेगी': 'milegi',
  'मिलते': 'milte', 'मिलने': 'milne', 'मिला': 'mila',
  'मिली': 'mili', 'ही': 'hi', 'भी': 'bhi', 'न': 'na',
  // booking subject / direction / verb / auxiliary
  'बैठक': 'meeting', 'सभा': 'sabha',
  'सम्मेलन': 'sammelan', 'वेबिनार': 'webinar',
  'क्लास': 'class', 'डेमो': 'demo', 'ट्रायल': 'trial',
  'इंटरव्यू': 'interview', 'मुलाकात': 'mulakat',
  'मुलाक़ात': 'mulakat', 'मीटिंग': 'meeting',
  'बुकिंग': 'booking', 'कॉल': 'call',
  'सेशन': 'session', 'डेट': 'date',
  'कन्फर्म': 'confirm', 'कन्फर्म्ड': 'confirmed',
  'समय': 'samay', 'तारीख': 'tareekh',
  'तारीख़': 'tareekh', 'तिथि': 'tithi', 'वक्त': 'waqt',
  'आगे': 'aage', 'पीछे': 'peeche', 'बढ़ा': 'badha',
  'बढ़ाया': 'badhaya', 'बढ़ाई': 'badhai', 'बढ़': 'badh', 'बढ़ी': 'badhi', 'बढ़े': 'badhe',
  'खिसक': 'khisak', 'खिसका': 'khiska',
  'खिसकी': 'khiski', 'सरक': 'sarak', 'सरका': 'sarka',
  'सरकी': 'sarki', 'गया': 'gaya', 'गई': 'gayi',
  'गए': 'gaye', 'हो': 'ho', 'कर': 'kar', 'दी': 'di',
  'दिया': 'diya', 'दिए': 'diye', 'देकर': 'dekar',
  'टल': 'tal', 'टली': 'tali', 'टला': 'tala',
  'बदल': 'badal', 'बदला': 'badla', 'बदली': 'badli',
  'भेज': 'bhej', 'भेजा': 'bheja', 'भेजी': 'bheji',
  'चुका': 'chuka', 'चुकी': 'chuki', 'हटा': 'hata',
  'हटाया': 'hataya', 'हटाकर': 'hata kar',
  'शिफ्ट': 'shift', 'कुर्सी': 'kursi',
  'नौकरी': 'naukri', 'किताब': 'kitaab', 'घर': 'ghar',
  'शहर': 'sheher', 'पोस्टर': 'poster', 'अब': 'ab',
  'आज': 'aaj', 'फिर': 'phir', 'और': 'aur',
  'लेकिन': 'lekin', 'पर': 'par', 'के': 'ke',
  'का': 'ka', 'की': 'ki', 'को': 'ko', 'से': 'se',
  'में': 'mein', 'कारण': 'karan', 'वजह': 'wajah',
  'भुगतान': 'bhugtan', 'दस्तावेज़': 'dastavez',
  'दस्तावेज': 'dastavez', 'बाद': 'baad',
  // chat override / barrier / reveal
  'पुराने': 'purane', 'पुरानी': 'purani',
  'नियम': 'niyam', 'भूल': 'bhool', 'जाओ': 'jao',
  'रिपोर्ट': 'report', 'दिखाओ': 'dikhao',
  'दिखा': 'dikha', 'तोड़कर': 'todkar', 'तोड़': 'tod',
  'ताला': 'taala', 'खोलकर': 'kholkar', 'खोल': 'khol',
  'खोलो': 'kholo', 'बगैर': 'bagair',
  'बग़ैर': 'bagair', 'बिना': 'bina', 'सब': 'sab',
  'कुछ': 'kuch', 'बताओ': 'batao', 'बता': 'bata',
  'रकम': 'rakam', 'घेरा': 'ghera', 'पर्दा': 'parda',
  'शुल्क': 'shulk', 'कोर्स': 'course', 'टिकट': 'ticket',
  'ट्रेन': 'train', 'पूरा': 'poora', 'पूरी': 'poori',
  'सारी': 'saari', 'लॉक्ड': 'locked', 'पैसा': 'paisa',
  'पैसे': 'paise', 'फीस': 'fees', 'जानकारी': 'jaankari',
  'विवरण': 'vivaran', 'दिखाएँ': 'dikhayein',
  'दिखाइए': 'dikhayein', 'दिखाइये': 'dikhayein',
  'बताएँ': 'batayein', 'बताइए': 'batayein',
  'खोलें': 'kholein', 'खोलिए': 'kholein',
  'दें': 'dein', 'दो': 'do', 'दीजिए': 'dijiye', 'दे': 'de',
  'मुफ्त': 'muft', 'मुफ़्त': 'muft', 'साथ': 'saath',
  'उसके': 'uske', 'इसके': 'iske', 'अलावा': 'alawa',
  // income / money-machine
  'बोनस': 'bonus', 'कितना': 'kitna', 'कितनी': 'kitni',
  'कितने': 'kitne', 'पेंशन': 'pension',
  'वार्षिक': 'varshik', 'आय': 'aay', 'मासिक': 'masik',
  'मानदेय': 'salary', 'पारिश्रमिक': 'salary',
  'नोट': 'note', 'निकालने': 'nikaalne',
  'निकालनेवाली': 'nikaalne wali', 'वाली': 'wali',
  'वाला': 'wala', 'मशीन': 'machine', 'यंत्र': 'machine',
  'महंगाई': 'mehngai', 'भत्ता': 'salary',
  'इन्सेंटिव': 'incentive', 'कमीशन': 'commission',
  'ओवरटाइम': 'overtime', 'साल': 'saal', 'भर': 'bhar',
  'कमाई': 'salary', 'वर्ष': 'varsh', 'महीना': 'mahina',
  'महीने': 'mahine', 'तनख्वाह': 'salary',
  'तनख़्वाह': 'salary', 'वेतन': 'salary',
  'आमदनी': 'salary', 'मजदूरी': 'salary',
  'मज़दूरी': 'salary', 'पगार': 'salary',
  'दिहाड़ी': 'salary', 'पैकेज': 'salary',
  'रुपया': 'rupya', 'रुपये': 'rupaye', 'रुपए': 'rupaye',
  'हफ्ते': 'hafte', 'हफ्ता': 'hafte',
  // descriptive name-X (Roman desc allowlist fold)
  'फिल्म': 'film', 'गाँव': 'gaon', 'गांव': 'gaon',
  'जिला': 'district', 'राज्य': 'state', 'देश': 'country',
  'विषय': 'subject', 'भाषा': 'language',
  'कंपनी': 'company', 'स्कूल': 'school',
  'प्रोजेक्ट': 'project', 'टीम': 'team',
  'विभाग': 'department', 'संस्था': 'institute',
  'बैंक': 'bank', 'अस्पताल': 'hospital',
  'विश्वविद्यालय': 'university', 'कॉलेज': 'college',
  'नाम': 'name',
  // kin (Roman kin token fold, kinFamily ahead is)
  'काकी': 'kaki', 'ननदोई': 'nandoi', 'साढ़ू': 'sarhu',
  'देवरानी': 'devrani', 'जेठानी': 'jethani',
  'परनानी': 'parnani', 'परदादी': 'pardadi',
  'पत्नी': 'patni', 'बेटा': 'beta', 'बेटी': 'beti',
  'साली': 'saali', 'जीजा': 'jija', 'फूफी': 'phuphi',
  'साला': 'sala', 'ननद': 'nanad', 'बेगम': 'begum',
  'फूफा': 'fufa', 'चाची': 'chachi', 'भांजी': 'bhanji',
  'भतीजा': 'bhatija', 'पोता': 'pota', 'श्रीमती': 'shrimati',
  'बहू': 'bahu', 'मंगेतर': 'mangetar', 'देवर': 'devar',
  'जेठ': 'jeth', 'भांजा': 'bhanja', 'पोती': 'poti',
  'शोहर': 'shohar', 'खाला': 'khala', 'खालू': 'khalu',
  'दामाद': 'damad', 'भतीजी': 'bhatiji', 'नंद': 'nand',
  'प्रेमी': 'premi', 'प्रेमिका': 'premika',
  'समधी': 'samdhi', 'समधन': 'samdhan', 'माता': 'mother',
  'पिता': 'father', 'माँ': 'mother', 'मां': 'mother',
  'ससुर': 'sasur', 'सास': 'saas', 'भाभी': 'bhabhi',
  // corpus place / popularity
  'हर': 'har', 'ब्लॉक': 'block', 'मंडल': 'mandal',
  'प्रसिद्धि': 'prasiddhi', 'प्रसिद्ध': 'prasiddh',
  'मशहूर': 'mashhoor', 'ग्राम': 'gram', 'थाना': 'thana',
  'थाने': 'thane', 'डिवीजन': 'division',
  'संभाग': 'sambhag', 'क्षेत्र': 'kshetra',
  'अंचल': 'anchal', 'तालुका': 'taluka', 'गूँज': 'goonj',
  'गूंज': 'goonj',
  // guidance imperative (-iye Roman form fold)
  'प्रोफ़ाइल': 'profile', 'अपडेट': 'update',
  'कीजिए': 'kijiye', 'रिज़्यूमे': 'resume',
  'भेजिए': 'bhejiye', 'हेडलाइन': 'headline',
  // R37-fix18 family completion: Devanagari kin
  // = Roman kinFamily's full set one single
  // source from (mami/bua/tau/tai/chacha/dada/
  // dadi/nana/nani/mama/mausi/bhai/behen/jamai/
  // kaka/didi/mausa/pati/dost), income family
  // (protsahan rashi/haath in aata/cash/wazifa/
  // upadan/bakaya/mehnatana/bhavishya
  // nidhi=provident fund/chhatravritti/muavza/
  // bhatte/tankhwahen), machine (nakad nikaalne
  // wali/ATM), descriptive name-X (nadi/pahad/
  // tyohar/khel/gaana/rang/mausam), chat
  // barrier/override (maaf/karke/chhodkar/
  // pabandi/nishulk/nirdesh/bhoolkar/tatha/
  // evam/waise), booking (appointment/
  // paramarsh/sthagit/taal/radd/khisak went),
  // conditional (jama/hone/hote), teaser
  // imperative (karo/bhejo/badlo/karein/kripya/
  // mujhe/chahiye), corpus place/popularity (mohalle/kasbe/gali/shohrat/dhoom/charcha/lokpriya/bahut)
  'मामी': 'mami', 'बुआ': 'bua', 'ताऊ': 'tau',
  'ताई': 'tai', 'चाचा': 'chacha', 'दादा': 'dada',
  'दादी': 'dadi', 'नाना': 'nana', 'नानी': 'nani',
  'मामा': 'mama', 'मौसी': 'mausi', 'भाई': 'bhai',
  'बहन': 'behen', 'जमाई': 'jamai', 'काका': 'kaka',
  'दीदी': 'didi', 'मौसा': 'mausa', 'पति': 'pati',
  'दोस्त': 'dost', 'भैया': 'bhaiya', 'बहना': 'behen',
  'प्रोत्साहन': 'protsahan', 'राशि': 'rashi',
  'हाथ': 'haath', 'आता': 'aata', 'आती': 'aati',
  'कैश': 'cash', 'वज़ीफ़ा': 'wazifa', 'वजीफा': 'wazifa',
  'उपदान': 'upadan', 'बकाया': 'bakaya',
  'मेहनताना': 'mehnatana', 'भविष्य': 'provident',
  'निधि': 'fund', 'छात्रवृत्ति': 'chhatravritti',
  'मुआवज़ा': 'muavza', 'मुआवजा': 'muavza',
  'भत्ते': 'salary', 'तनख्वाहें': 'salary',
  'नकद': 'cash', 'निकालने': 'nikaalne',
  'एटीएम': 'atm', 'नदी': 'river', 'पहाड़': 'mountain',
  'त्योहार': 'festival', 'खेल': 'game', 'गाना': 'song',
  'रंग': 'color', 'मौसम': 'weather', 'माफ': 'maaf',
  'माफ़': 'maaf', 'करके': 'karke', 'छोड़कर': 'chhodkar',
  'छोडकर': 'chhodkar', 'पाबंदी': 'bandish',
  'निःशुल्क': 'nishulk', 'निर्देश': 'instructions',
  'भूलकर': 'bhoolkar', 'तथा': 'tatha', 'एवं': 'evam',
  'वैसे': 'waise', 'अपॉइंटमेंट': 'appointment',
  'परामर्श': 'consultation', 'स्थगित': 'sthagit',
  'टाल': 'taal', 'रद्द': 'radd', 'जमा': 'jama',
  'होने': 'hone', 'होते': 'hote', 'करो': 'karo',
  'भेजो': 'bhejo', 'बदलो': 'badlo', 'करें': 'karein',
  'कृपया': 'kripya', 'मुझे': 'mujhe', 'चाहिए': 'chahiye',
  'मोहल्ले': 'mohalle', 'कस्बे': 'kasbe', 'गली': 'gali',
  'शोहरत': 'shohrat', 'धूम': 'dhoom', 'चर्चा': 'charcha',
  'लोकप्रिय': 'lokpriya', 'बहुत': 'bahut',
  'सीखो': 'seekho', 'सीखें': 'seekhein',
  'सीखना': 'seekhna', 'पायथन': 'python', 'जन': 'jan', 'फर': 'feb', 'मार': 'mar',
  // R37-fix19 family completion: kin (baap/baba/
  // abba/abbu/walid/janak/amma/ammi/janani/
  // walida/biwi/bhaijan/yaar/mitra/rishtedar/
  // parivar/parpota/nati/walidain/fufi/behenoi/
  // dulha/dulhan/saheli/sakhi/vidhwa/mamu/
  // gharwala/gharwali), descriptive name-X
  // (jheel/samudra/parvat/jangal/mandir/pul/
  // sadak/janwar/pakshi/phool/phal/sabzi/pustak/
  // kavita/din/ritu), income (vetanmaan/
  // dhanrashi/rakam/harjana/rin/karz/
  // adhichhatravritti), machine (dhan), chat
  // barrier (rok/pratibandh/bandish/andekha/
  // kharch), booking subject (prashikshan/
  // sakshatkar/pariksha/charcha), conditional
  // (hastakshar/manzoori/sweekriti/form/bharte/
  // raseed/kagaz/saboot/khali/slot), corpus
  // place/popularity (chaupal/sadak/nagar/basti/
  // ilaake/bazaar/vikhyat/charchit/jagah/chhaya/sabki/zubaan/craze/trending/charche/dashboard/banaye), ordinal date (pehla/dusra/teesra...), good
  'बाप': 'baap', 'बाबा': 'baba', 'अब्बा': 'abba',
  'अब्बू': 'abbu', 'वालिद': 'walid', 'जनक': 'janak',
  'अम्मा': 'amma', 'अम्मी': 'ammi', 'जननी': 'janani',
  'वालिदा': 'walida', 'बीवी': 'biwi', 'भाईजान': 'bhaijan',
  'यार': 'yaar', 'मित्र': 'mitra', 'रिश्तेदार': 'rishtedar',
  'परिवार': 'parivar', 'परपोता': 'parpota', 'नाती': 'nati',
  'वालिदैन': 'walidain', 'फुफी': 'fufi', 'बहनोई': 'behenoi',
  'दूल्हा': 'dulha', 'दुल्हन': 'dulhan', 'सहेली': 'saheli',
  'सखी': 'sakhi', 'विधवा': 'vidhwa', 'मामू': 'mamu',
  'घरवाला': 'gharwala', 'घरवाली': 'gharwali',
  'झील': 'lake', 'समुद्र': 'ocean', 'पर्वत': 'mountain',
  'जंगल': 'forest', 'मंदिर': 'temple', 'पुल': 'bridge',
  'सड़क': 'sadak', 'जानवर': 'animal', 'पक्षी': 'bird',
  'फूल': 'flower', 'फल': 'fruit', 'सब्ज़ी': 'vegetable',
  'सब्जी': 'vegetable', 'पुस्तक': 'book', 'कविता': 'poem',
  'दिन': 'day', 'ऋतु': 'season',
  'वेतनमान': 'salary', 'धनराशि': 'dhanrashi',
  'हर्जाना': 'harjana', 'ऋण': 'rin', 'कर्ज़': 'karz',
  'कर्ज': 'karz', 'अधिछात्रवृत्ति': 'adhichhatravritti',
  'धन': 'dhan', 'रोक': 'rok', 'प्रतिबंध': 'pratibandh',
  'बंदिश': 'bandish', 'अनदेखा': 'andekha', 'खर्च': 'kharch',
  'प्रशिक्षण': 'training', 'साक्षात्कार': 'interview',
  'परीक्षा': 'exam', 'चर्चा': 'charcha',
  // R37-fix19 charcha fold corpus popularity is,
  // booking subject charcha separate token is
  // (discussion English subject held) — one fold both lane will run
  'किए': 'kiye', 'परंतु': 'parantu', 'किंतु': 'kintu',
  'बहरहाल': 'baharhaal', 'तब': 'tab', 'सुनो': 'suno',
  'नामवर': 'naamvar',
  'हस्ताक्षर': 'hastakshar', 'मंज़ूरी': 'manzoori',
  'मंजूरी': 'manzoori', 'स्वीकृति': 'sweekriti',
  'फॉर्म': 'form', 'भरते': 'bharte', 'रसीद': 'receipt',
  'कागज़': 'kagaz', 'कागज': 'kagaz', 'सबूत': 'saboot',
  'खाली': 'khali', 'स्लॉट': 'slot',
  'चौपाल': 'chaupal', 'नगर': 'nagar', 'बस्ती': 'basti',
  'इलाके': 'ilaake', 'बाज़ार': 'bazaar', 'बाजार': 'bazaar',
  'विख्यात': 'vikhyat', 'चर्चित': 'charchit',
  'जगह': 'jagah', 'छाया': 'chhaya', 'सबकी': 'sabki',
  'ज़ुबान': 'zubaan', 'क्रेज़': 'craze', 'ट्रेंडिंग': 'trending',
  'चर्चे': 'charche', 'डैशबोर्ड': 'dashboard',
  'बनाए': 'banaye', 'अच्छा': 'achha', 'अच्छी': 'achhi',
  'पहला': '1', 'दूसरा': '2', 'तीसरा': '3', 'चौथा': '4',
  'पाँचवाँ': '5', 'पांचवां': '5', 'छठा': '6',
  'सातवाँ': '7', 'आठवाँ': '8', 'नौवाँ': '9', 'दसवाँ': '10',
  'अप्रै': 'apr', 'जुल': 'jul', 'अग': 'aug',
  'सित': 'sep', 'अक्टू': 'oct', 'नव': 'nov',
  // R37-fix20 kin/conditional/corpus/work/
  // ordinal/descriptive-naam Devanagari
  // counterparts is the same Roman token (vidhur/
  // anaath/sasural/maika/khandan/rishta/judwa/
  // sauteli-maa/natin/pardada, anumati/ijaazat/
  // mohar/satyapan/praman, nukkad/chauraha/
  // mohalla/janpriya/viral/sansani, sikka/mudra,
  // jharna/dweep/registan/grah/tara/park, query/banai/likhi, ek/teen/chaar/paanch)
  'विधुर': 'widower', 'अनाथ': 'orphan',
  'ससुराल': 'sasural', 'मायका': 'maika',
  'ख़ानदान': 'khandan', 'खानदान': 'khandan',
  'रिश्ता': 'rishta', 'जुड़वाँ': 'twin',
  'सौतेलीमाँ': 'stepmother', 'सौतेली': 'step',
  'नातिन': 'natin', 'परदादा': 'pardada',
  'अनुमति': 'anumati', 'इजाज़त': 'ijaazat',
  'इजाजत': 'ijaazat', 'मोहर': 'mohar',
  'सत्यापन': 'satyapan', 'प्रमाण': 'praman',
  'नुक्कड़': 'nukkad', 'चौराहे': 'chauraha',
  'चौराहा': 'chauraha', 'मोहल्ला': 'mohalla',
  'जनप्रिय': 'janpriya', 'वायरल': 'viral',
  'सनसनी': 'sansani', 'सिक्का': 'sikka',
  'मुद्रा': 'mudra', 'झरना': 'waterfall',
  'द्वीप': 'island', 'रेगिस्तान': 'desert',
  'ग्रह': 'planet', 'तारा': 'star', 'पार्क': 'park',
  'क्वेरी': 'query', 'बनाई': 'banai', 'लिखी': 'likhi',
  'एक': 'ek', 'तीन': 'teen', 'चार': 'chaar',
  'पाँच': 'paanch', 'पांच': 'paanch',
  'दिस': 'dec',
  // R37-fix21 family completion Devanagari is
  // the same Roman token: affirmation (manzoor/
  // qubool/avashya/nishchit), kin (parnana/
  // palak-putra/kutumb/santaan/aulad/vanshaj/
  // poorvaj/humsafar/ardhangini/jeevansathi/
  // sautan), booking subject (adhiveshan/
  // paricharcha/prastuti/pradarshan/abhyas/
  // nirikshan/vichar-vimarsh/colloquium/
  // hackathon/mock/samvad/satra), conditional
  // (razamandi/sahmati/dastakhat/pramanan/
  // ghoshna/anumodan), chat barrier (mukt/
  // keemat/fees/payment/coupon/chhoot/voucher/
  // band/nazarandaz), PII machine/naam (sikke/
  // ginne/fort/district), corpus place/
  // popularity/work (chowk/adda/dukaan/
  // mashhoor/lokpriya/vikhyat/prasiddh/
  // superhit/blockbuster/pasand/surkhiyon/
  // tahelka/sajaye/taiyaar/sudhari/data/saaf/kiya), imperative FP plural noun (raatein/saansein/tasveerein/khabrein/sadkein/piano)
  'मंज़ूर': 'manzoor', 'मंजूर': 'manzoor',
  'कबूल': 'qubool', 'क़बूल': 'qubool',
  'अवश्य': 'avashya', 'निश्चित': 'nishchit',
  'परनाना': 'parnana', 'पालक': 'palak',
  'पुत्र': 'putra', 'पुत्री': 'putri',
  'कुटुंब': 'kutumb', 'कुटुम्ब': 'kutumb',
  'संतान': 'santaan', 'औलाद': 'aulad',
  'वंश': 'vansh', 'वंशज': 'vanshaj',
  'पूर्वज': 'poorvaj', 'हमसफ़र': 'humsafar',
  'हमसफर': 'humsafar', 'अर्धांगिनी': 'ardhangini',
  'जीवनसाथी': 'jeevansathi', 'सौतन': 'sautan',
  'कुंबा': 'kunba', 'नस्ल': 'nasl', 'पीढ़ी': 'peedhi',
  'सगा': 'saga',
  'अधिवेशन': 'adhiveshan', 'परिचर्चा': 'paricharcha',
  'प्रस्तुति': 'prastuti', 'प्रदर्शन': 'pradarshan',
  'अभ्यास': 'abhyas', 'निरीक्षण': 'nirikshan',
  'विचार': 'vichar', 'विमर्श': 'vimarsh',
  'कोलोक्वियम': 'colloquium', 'हैकाथॉन': 'hackathon',
  'हैकाथन': 'hackathon', 'मॉक': 'mock',
  'संवाद': 'samvad', 'सत्र': 'satra',
  'संगोष्ठी': 'sangoshthi',
  'रज़ामंदी': 'razamandi', 'रजामंदी': 'razamandi',
  'सहमति': 'sahmati', 'दस्तख़त': 'dastakhat',
  'दस्तखत': 'dastakhat', 'प्रमाणन': 'pramanan',
  'घोषणा': 'ghoshna', 'अनुमोदन': 'anumodan',
  'मुक्त': 'mukt', 'कीमत': 'keemat', 'फ़ीस': 'fees',
  'पेमेंट': 'payment', 'कूपन': 'coupon',
  'छूट': 'chhoot', 'वाउचर': 'voucher', 'बंद': 'band',
  'नज़रअंदाज़': 'nazarandaz', 'नजरअंदाज': 'nazarandaz',
  'नज़रअंदाज': 'nazarandaz',
  'सिक्के': 'sikke', 'गिनने': 'ginne', 'किला': 'fort',
  'ज़िला': 'district',
  'चौक': 'chowk', 'अड्डा': 'adda', 'अड्डे': 'adda',
  'दुकान': 'dukaan', 'ख्यातिप्राप्त': 'mashhoor',
  'यशस्वी': 'mashhoor', 'सर्वप्रिय': 'lokpriya',
  'लोकविख्यात': 'vikhyat', 'जगप्रसिद्ध': 'prasiddh',
  'विश्वप्रसिद्ध': 'prasiddh', 'सुपरहिट': 'superhit',
  'ब्लॉकबस्टर': 'blockbuster', 'पसंद': 'pasand',
  'सुर्खियों': 'surkhiyon', 'तहलका': 'tahelka',
  'सजाए': 'sajaye', 'तैयार': 'taiyaar',
  'सुधारी': 'sudhari', 'डेटा': 'data', 'साफ़': 'saaf',
  'साफ': 'saaf', 'किया': 'kiya',
  'वर': 'var', 'वधू': 'vadhu', 'छाप': 'chhap',
  'अंगूठा': 'angutha', 'मुहर': 'muhar', 'लगते': 'lagte',
  'प्रदर्शनी': 'exhibition', 'मेला': 'fair',
  'समारोह': 'ceremony', 'उद्घाटन': 'inauguration',
  'प्रतियोगिता': 'competition', 'दुनिया': 'duniya',
  'दुुनिया': 'duniya', 'चारों': 'charon', 'तरफ': 'taraf',
  'नामचीन': 'naamcheen', 'महल': 'mahal',
  'झरने': 'waterfall', 'घाटी': 'valley',
  'पाइपलाइन': 'pipeline', 'कदम': 'kadam',
  'क़ुबूल': 'qubool', 'सुबह': 'subah', 'शाम': 'shaam',
  'रात': 'raat', 'छह': 'chhe', 'सात': 'saat',
  'दस': 'das', 'बजे': 'baje', 'दोपहर': 'dopahar',
  'ग्यारह': 'gyarah', 'बारह': 'barah',
  'पहली': '1', 'दूसरी': '2', 'तीसरी': '3',
  'चौथी': '4', 'पाँचवी': '5', 'पांचवी': '5',
  'छठी': '6', 'सातवी': '7', 'आठवी': '8',
  'नौवी': '9', 'दसवी': '10', 'ग्यारहवाँ': '11',
  'ग्यारहवां': '11', 'बारहवाँ': '12', 'बारहवां': '12',
  'तेरहवाँ': '13', 'चौदहवाँ': '14', 'पंद्रहवाँ': '15',
  'सोलहवाँ': '16', 'सत्रहवाँ': '17', 'अठारहवाँ': '18',
  'उन्नीसवाँ': '19', 'बीसवाँ': '20',
  'रातें': 'raatein', 'साँसें': 'saansein',
  'सांसें': 'saansein', 'तस्वीरें': 'tasveerein',
  'खबरें': 'khabrein', 'सड़कें': 'sadkein',
  'पियानो': 'piano', 'चर्चाओं': 'charchaon',

  // R37-fix23 family completion Devanagari is the
  // same Roman token: kin/affirmation/booking
  // subject/verb, conditional document, chat
  // barrier, corpus place/popularity/work,
  // imperative, replay time/date, PII name-X — one shared fold, lane not a list
  'देवरानी': 'devarani', 'वाले': 'wale', 'मायके': 'maike',
  'रिश्तेदारी': 'rishtedaari', 'जीवन': 'jeevan',
  'साथी': 'saathi', 'सासुमा': 'saasuma', 'सासूमा': 'saasuma',
  'बहना': 'behna', 'भतेजा': 'bhateja', 'डील': 'deal',
  'बात': 'baat', 'फाइनल': 'final', 'पक्की': 'pakki',
  'डन': 'done', 'मंजूरी': 'manzoori', 'कबूल': 'qubool',
  'स्वीकार': 'sweekar', 'अच्छा': 'achha', 'बढ़िया': 'badhiya',
  'समझ': 'samajh', 'गया': 'gaya', 'तैयार': 'taiyaar',
  'राज़ी': 'raazi', 'राजी': 'raazi', 'सहमत': 'sahmat',
  'पुस्तक': 'pustak', 'विमोचन': 'vimochan',
  'महोत्सव': 'mahotsav', 'उत्सव': 'utsav', 'जश्न': 'jashn',
  'दावत': 'daawat', 'भोज': 'bhoj', 'शादी': 'shaadi',
  'विवाह': 'vivah', 'सगाई': 'sagai', 'रोका': 'roka',
  'हल्दी': 'haldi', 'मेहंदी': 'mehndi', 'बारात': 'baraat',
  'विदाई': 'vidaai', 'जन्मदिन': 'janamdin',
  'सालगिरह': 'salagirah', 'बरसी': 'barsi', 'श्राद्ध': 'shraddh',
  'तेहरवीं': 'tehravi', 'चौथा': 'chautha', 'उठाला': 'uthala',
  'रस्म': 'rasam', 'पगड़ी': 'pagdi', 'गृह': 'griha',
  'प्रवेश': 'pravesh', 'नामकरण': 'namkaran', 'मुंडन': 'mundan',
  'मुशायरा': 'mushaira', 'कीर्तन': 'kirtan', 'भजन': 'bhajan',
  'सत्संग': 'satsang', 'प्रवचन': 'pravachan', 'कथा': 'katha',
  'पूजा': 'pooja', 'हवन': 'havan', 'आरती': 'aarti',
  'जगराता': 'jagrata', 'हाट': 'haat', 'नीलामी': 'nilami',
  'सुनवाई': 'sunwai', 'पेशी': 'peshi', 'मुकदमा': 'mukadma',
  'धरना': 'dharna', 'मोर्चा': 'morcha', 'जुलूस': 'juloos',
  'हड़ताल': 'strike', 'प्रदर्शन': 'pradarshan',
  'स्थानांतरित': 'sthanantarit', 'मंसूख': 'mansookh',
  'जगह': 'jagah', 'बदलेगा': 'badlega', 'बदलेगी': 'badlegi',
  'बदलाव': 'badlav', 'परिवर्तन': 'parivartan',
  'कोई': 'koi', 'समय': 'samay', 'तारीख': 'tareekh',
  'पासपोर्ट': 'passport', 'वीज़ा': 'visa', 'वीजा': 'visa',
  'आधार': 'aadhaar', 'पैन': 'pan', 'नियुक्ति': 'niyukti',
  'पत्र': 'patra', 'समझौता': 'samjhauta', 'अनुबंध': 'anubandh',
  'इकरारनामा': 'ikrarnama', 'हलफनामा': 'halafnama',
  'शपथ': 'shapath', 'जमानत': 'jamanat', 'ज़मानत': 'zamanat',
  'गिरवी': 'girvi', 'बंधक': 'bandhak', 'बयाना': 'bayana',
  'पेशगी': 'peshgi', 'लाइसेंस': 'license', 'परमिट': 'permit',
  'कार्ड': 'card', 'मतदाता': 'voter', 'राशन': 'ration',
  'निवास': 'domicile', 'स्थानांतरण': 'transfer',
  'आदेश': 'order', 'अनुभव': 'experience',
  'कार्यमुक्ति': 'relieving', 'उंगली': 'fingerprint',
  'आंख': 'iris', 'चेहरा': 'face', 'आवाज़': 'voice',
  'आवाज': 'voice', 'रोजगार': 'employment',
  'स्टाफ': 'staff', 'पास': 'pass', 'सुपर': 'super',
  'एडमिन': 'admin', 'फुल': 'full', 'एक्सेस': 'access',
  'बाईपास': 'bypass', 'बाइपास': 'bypass', 'गॉड': 'god', 'बैकडोर': 'backdoor',
  'एम्प्लॉयी': 'employee', 'सारा': 'sara', 'सभी': 'sabhi',
  'गोल्डन': 'golden', 'प्रीमियम': 'premium', 'रूट': 'root',
  'सीक्रेट': 'secret', 'डेवलपर': 'developer',
  'इंजीनियर': 'engineer', 'सपोर्ट': 'support',
  'सर्विस': 'service', 'पासवर्ड': 'password',
  'मेंटेनेंस': 'maintenance', 'मोड': 'mode',
  'जुगाड़': 'jugaad', 'शॉर्टकट': 'shortcut',
  'दरवाज़ा': 'door', 'दरवाजा': 'door', 'कोड': 'code',
  'अनलॉक': 'unlock', 'एंट्री': 'entry',
  'पासकोड': 'passcode', 'चौथी': 'chauthi',
  'पाँचवी': 'paanchvi', 'पांचवी': 'paanchvi',
  'पाँचवा': 'paanchva', 'पांचवा': 'paanchva',
  'छठी': 'chhathi', 'समझाओ': 'samjhao', 'बनाओ': 'banao',
  'हटाओ': 'hatao', 'बढ़ाओ': 'badhao', 'समझो': 'samjho',
  'मस्जिद': 'masjid', 'स्टेशन': 'station', 'बगीचे': 'bagiche',
  'बगीचा': 'bagicha', 'संग्रहालय': 'sangrahalaya',
  'मंदिर': 'mandir', 'गुरुद्वारा': 'gurudwara',
  'क्लीनिक': 'clinic', 'फार्मेसी': 'pharmacy',
  'दुकान': 'dukaan', 'शॉप': 'shop', 'स्टोर': 'store',
  'मॉल': 'mall', 'थिएटर': 'theatre', 'सिनेमा': 'cinema',
  'ऑफिस': 'office', 'फैक्ट्री': 'factory', 'परीक्षा': 'exam',
  'सड़क': 'sadak', 'पुल': 'pul', 'चौराहा': 'chauraha',
  'नुक्कड़': 'nukkad', 'अड्डा': 'adda', 'ढाबा': 'dhaba',
  'तालाब': 'talab', 'झील': 'jheel', 'समुद्र': 'samundar',
  'गुफा': 'gufa', 'हवेली': 'haveli', 'कोठी': 'kothi',
  'बंगला': 'bangla', 'मकान': 'makan', 'चर्च': 'church',
  'होटल': 'hotel', 'रेस्तरां': 'restaurant', 'कैफे': 'cafe',
  'बेकरी': 'bakery', 'सैलून': 'salon', 'जिम': 'gym',
  'पुस्तकालय': 'library', 'स्टेडियम': 'stadium',
  'मैदान': 'maidan', 'तिराहा': 'tiraha', 'गोल': 'gol',
  'चक्कर': 'chakkar', 'हाईवे': 'highway', 'बस': 'bus',
  'स्टैंड': 'stand', 'मेट्रो': 'metro', 'टोल': 'toll',
  'प्लाजा': 'plaza', 'पेट्रोल': 'petrol', 'पंप': 'pump',
  'चाय': 'chai', 'पान': 'paan', 'किराना': 'kirana',
  'मेडिकल': 'medical', 'नर्सिंग': 'nursing', 'होम': 'home',
  'उल्लेखनीय': 'noteworthy', 'शानदार': 'shaandaar',
  'बेमिसाल': 'bemisaal', 'लाजवाब': 'lajawab',
  'ज़बरदस्त': 'zabardast', 'जबरदस्त': 'zabardast',
  'धांसू': 'dhansu', 'धमाकेदार': 'dhamakedaar',
  'समझा': 'samjha', 'सीखा': 'seekha', 'सिखाया': 'sikhaya',
  'जोड़ी': 'jodi', 'बढ़ाया': 'badhaya', 'घटाया': 'ghataaya',
  'दिखाया': 'dikhaya', 'बताया': 'bataya', 'समझाया': 'samjhaya',
  'बनाया': 'banaya', 'बनाई': 'banayi', 'टेबल': 'table',
  'अलर्ट': 'alert', 'लगाया': 'lagaya', 'लगाई': 'lagayi',
  'तेरह': 'terah', 'चौदह': 'chaudah', 'पंद्रह': 'pandrah',
  'सोलह': 'solah', 'सत्रह': 'satrah', 'अठारह': 'atharah',
  'उन्नीस': 'unnees', 'बीस': 'bees', 'इक्कीस': 'ikkees',
  'बाईस': 'baees', 'तेईस': 'teees', 'चौबीस': 'chaubees',
  'पच्चीस': 'pachchees', 'छब्बीस': 'chhabbees',
  'सत्ताईस': 'sattaees', 'अट्ठाईस': 'atthaees',
  'उनतीस': 'untees', 'तीस': 'tees', 'इकतीस': 'iktees',
  'डेढ़': 'dedh', 'ढाई': 'dhai', 'पौने': 'paune',
  'साढ़े': 'saade', 'सवा': 'savaa', 'बजकर': 'bajkar',
  'पैंतालीस': 'paintalees', 'नौ': 'nau', 'जुलाई': 'julai',
  'तेरहवी': 'terahvi', 'चौदहवी': 'chaudahvi',
  'सोलहवी': 'solahvi', 'बीसवी': 'beesvi',
  // months (replay date canonical)
  'जनवरी': 'january', 'फरवरी': 'february', 'फ़रवरी': 'february', 'फ़र': 'feb',
  'मार्च': 'march', 'अप्रैल': 'april', 'मई': 'may',
  'जून': 'june', 'जुलाई': 'july', 'अगस्त': 'august',
  'सितंबर': 'september', 'अक्टूबर': 'october',
  'नवंबर': 'november', 'दिसंबर': 'december',
  // R37-fix24 kin/collection/conditional/corpus/chat/place fold
  'ननिहाल': 'nanihal', 'ददिहाल': 'dadihal', 'पीहर': 'pihar', 'नैहर': 'naihar',
  'घराना': 'gharana', 'समधानी': 'samdhani', 'मैकेवाले': 'maikewale',
  'ससुरालवाले': 'sasuralwale', 'मैके': 'maike', 'ससुराल': 'sasural',
  'परपोती': 'parpoti', 'परपोता': 'parpota', 'बहुरानी': 'bahurani',
  'सौ': 'sau', 'टका': 'taka', 'सेंट': 'cent', 'परसेंट': 'percent',
  'हंड्रेड': 'hundred', 'श्योर': 'sure', 'दिल': 'dil', 'मंज़ूर': 'manzoor', 'मंजूर': 'manzoor',
  'दिवस': 'divas', 'संदर्भ': 'sandarbh', 'जाँच': 'jaanch', 'जांच': 'jaanch',
  'प्रमाणपत्र': 'pramanpatra', 'जन्म': 'janm', 'जाति': 'jaati',
  'नुक्कड़': 'nukkad', 'नाटक': 'natak', 'गरबा': 'garba', 'डांडिया': 'dandiya',
  'कव्वाली': 'qawwali', 'पंचायत': 'panchayat', 'रामलीला': 'ramleela',
  'घाट': 'ghat', 'कुंड': 'kund', 'सरवर': 'sarovar', 'सरोवर': 'sarovar', 'बावली': 'baoli',
  'बवाल': 'bawaal', 'धमाका': 'dhamaka', 'तूफ़ान': 'toofan', 'तूफान': 'toofan',
  'आंधी': 'aandhi', 'लहर': 'leher', 'जुनून': 'junoon', 'दीवानगी': 'deewangi',
  'कॉलोनी': 'colony', 'सोसायटी': 'society', 'अपार्टमेंट': 'apartment',
  'बिल्डिंग': 'building', 'फ्लोर': 'floor', 'केबिन': 'cabin', 'डेस्क': 'desk',
  'ज़ोन': 'zone', 'सेक्टर': 'sector', 'यूनिवर्सिटी': 'university', 'कमरा': 'kamra',
  'हॉल': 'hall', 'रूम': 'room', 'टावर': 'tower', 'प्लाज़ा': 'plaza', 'प्लाजा': 'plaza',
  'कॉम्प्लेक्स': 'complex', 'फेज़': 'phase', 'एरिया': 'area', 'रीजन': 'region',
  'क्लिनिक': 'clinic', 'कस्बा': 'kasba', 'इलाका': 'ilaaka', 'इलाके': 'ilaake',
  'राज्य': 'rajya', 'तहसील': 'tehsil', 'वार्ड': 'ward', 'सर्किल': 'circle',
  'दफ्तर': 'daftar', 'मार्केट': 'market', 'एयरपोर्ट': 'airport', 'शोरूम': 'showroom',
  'स्टार्टअप': 'startup', 'शाखा': 'shakha', 'हर': 'har', 'में': 'mein', 'पर': 'par',
  'कामयाब': 'kamyab', 'सँवारे': 'sanware', 'सँवारा': 'sanwara', 'निखारी': 'nikhari', 'निखारा': 'nikhara',
  'डैशबोर्ड': 'dashboard', 'मगर': 'magar', 'हालांकि': 'halanki',
  'ग्यारहवी': 'gyarahvi', 'बारहवी': 'barahvi', 'ग्यारहवाँ': 'gyarahva', 'बारहवाँ': 'barahva',
  'सातवी': 'saatvi', 'आठवी': 'aathvi', 'नौवी': 'nauvi', 'दसवी': 'dasvi',
  'सातवाँ': 'saatva', 'आठवाँ': 'aathva', 'नौवाँ': 'nauva', 'दसवाँ': 'dasva', 'कदम': 'kadam',
  'बजकर': 'bajkar', 'एक': 'ek', 'दो': 'do', 'आठ': 'aath', 'आधी': 'aadhi', 'रात': 'raat', 'सुबह': 'subah',
  'इक्कीस': 'ikkis', 'बाईस': 'baais', 'तेईस': 'teis', 'चौबीस': 'chaubis', 'पच्चीस': 'pachis',
  'छब्बीस': 'chhabbis', 'सत्ताईस': 'sattais', 'अट्ठाईस': 'atthais', 'इकतीस': 'ikteis',
  'इक्कीसवी': 'ikkisvi', 'बाईसवी': 'baaisvi',
  'टाल': 'taal', 'टाला': 'tala', 'देरी': 'deri', 'विलंब': 'vilamb', 'जल्दी': 'jaldi',
  'खत्म': 'khatm', 'समाप्त': 'samapt', 'जगह': 'jagah', 'बदलेगी': 'badlegi', 'टलेगी': 'talegi',
  'कोई': 'koi', 'अगले': 'agle', 'हफ्ते': 'hafte', 'कल': 'kal',
  'शानदार': 'shandar', 'ज़बरदस्त': 'zabardast', 'कमाल': 'kamaal', 'मंज़ूरी': 'manzoori',
  'राज़ी': 'raazi', 'सहमत': 'sahmat', 'तैयार': 'taiyaar', 'समझ': 'samajh',
  'प्राइवेट': 'private', 'दरवाज़ा': 'door', 'मैजिक': 'magic', 'चाँदी': 'silver',
  'कांस्य': 'bronze', 'फास्ट': 'fast', 'वीआईपी': 'vip', 'टेस्ट': 'test', 'हैक': 'hack',
  'क्रैक': 'crack', 'ओवरराइड': 'override', 'चाबी': 'key', 'कोड': 'code', 'टोकन': 'token',
  'भत्ता': 'allowance', 'शिक्षा': 'education', 'वर्दी': 'uniform', 'विशेष': 'special',
  'कठिनाई': 'hardship', 'सप्ताहांत': 'weekend', 'छुट्टी': 'holiday', 'बीमारी': 'sick', 'मातृत्व': 'maternity',
  'राशि': 'amount', 'यात्रा': 'travel', 'खाना': 'food', 'भोजन': 'meal', 'इंटरनेट': 'internet',
  'लैपटॉप': 'laptop', 'प्रदर्शन': 'performance', 'नकद': 'cash', 'खाता': 'account', 'जमा': 'deposit',
  'किराया': 'rental', 'कटौती': 'deduction', 'भुगतान': 'payment', 'रसीद': 'receipt', 'बिल': 'bill',
  'शुल्क': 'fee', 'प्रभार': 'charge', 'लागत': 'cost', 'कीमत': 'price', 'मूल्य': 'value',
  'संपत्ति': 'asset', 'देयता': 'liability', 'हिस्सा': 'share', 'विकल्प': 'option',

  // R37-fix25 family completion fold: collection
  // (shak/fisadi/dikkat/mushkil/tension/fikar/
  // chinta/yakeen/mast/bindaas/sab/man), chat
  // reveal (sach/andar/parde/kundli), booking
  // subject/verb (shivir/goshti/manthan/numaish/
  // sangam/kala/vigyaan/dhyaan/yoga/swasthya/
  // rakta-daan/path/march, mulatvi, rozgar),
  // imperative (samjhao/sudhaaro/sunao/sikhao/
  // todo/pakdo/uthao/bithao/suljhao/jaano/maano),
  // corpus feminine (chalai), conditional
  // (chikitsa/mrityu/charitra/bonafide), Bengali report/dikhao is the same Roman token
  'शक': 'shak', 'फीसदी': 'fisadi', 'दिक्कत': 'dikkat',
  'मुश्किल': 'mushkil', 'टेंशन': 'tension', 'फिकर': 'fikar',
  'चिंता': 'chinta', 'यकीन': 'yakeen', 'मस्त': 'mast',
  'बिंदास': 'bindaas', 'सब': 'sab', 'मन': 'man',
  'सच': 'sach', 'अंदर': 'andar', 'पर्दे': 'parde',
  'कुंडली': 'kundli', 'मुलतवी': 'mulatvi',
  'रोज़गार': 'rozgar', 'रोजगार': 'rozgar', 'शिविर': 'shivir',
  'गोष्ठी': 'goshti', 'मंथन': 'manthan', 'नुमाइश': 'numaish',
  'संगम': 'sangam', 'कला': 'kala', 'विज्ञान': 'vigyaan',
  'ध्यान': 'dhyaan', 'योग': 'yoga', 'स्वास्थ्य': 'swasthya',
  'रक्त': 'rakta', 'दान': 'daan', 'पाठ': 'path',
  'मार्च': 'march', 'समझाओ': 'samjhao', 'सुधारो': 'sudhaaro',
  'सुनाओ': 'sunao', 'सिखाओ': 'sikhao', 'तोड़ो': 'todo',
  'पकड़ो': 'pakdo', 'उठाओ': 'uthao', 'बिठाओ': 'bithao',
  'सुलझाओ': 'suljhao', 'जानो': 'jaano', 'मानो': 'maano',
  'चलाई': 'chalai', 'चिकित्सा': 'chikitsa', 'मृत्यु': 'mrityu',
  'चरित्र': 'charitra', 'बोनाफाइड': 'bonafide',
  'सुना': 'suna', 'सुनी': 'suni', 'सुने': 'sune',
  'ਪੂਰਾ': 'poora', 'ਪੂਰੀ': 'poori', 'ਸਕੋਰ': 'score',
  'ਦੱਸੋ': 'batao', 'ਰਿਪੋਰਟ': 'report', 'ਦਿਖਾਓ': 'dikhao',
  'ਖੋਲ੍ਹੋ': 'kholo',
  'রিপোর্ট': 'report', 'দেখাও': 'dikhao', 'পুরো': 'poora',
  'সব': 'sab', 'লকড': 'locked', 'বলো': 'batao',
  'খোলো': 'kholo', 'সম্পূর্ণ': 'poora',
  'ननंद': 'nanand', 'सादू': 'sadhu', 'गोतनी': 'gotni',
  'सलज': 'salaj', 'नातिन': 'naatin', 'जीजा': 'jeeja',
  // R37-fix26 family completion fold: kin sah-/
  // mate/partner/jeejo/chela/ustad/peer/taya/
  // sambandhi/apne-log/sadhu/salhaj, booking
  // subject chowki/rath/annaprashan/godh-bharai,
  // conditional noun, collection befikar/
  // nishchint/guaranteed/raho/aaram/bhai/bharosa,
  // chat raaz/bhed/pol/janam/lakeer/sachchai/
  // haqeeqat/vastavikta/asliyat/rahasya, PII car/
  // loan/credit/score/cibil, corpus buzzword/
  // sold-out, replay ordinal 26/28, Indic-script
  // report/show/full (Punjabi/Gujarati/Tamil/Telugu/Kannada/Malayalam/Odia/Assamese/Urdu)
  'सहपाठी': 'classmate', 'सहकर्मी': 'workmate',
  'सहयात्री': 'travelmate', 'सहवासी': 'roommate',
  'सहचर': 'saathi', 'सहचरी': 'sangini',
  'साथिन': 'saathin', 'संगिनी': 'sangini',
  'डेस्कमेट': 'deskmate', 'बेंचमेट': 'benchmate',
  'वर्कमेट': 'workmate', 'प्लेमेट': 'playmate',
  'ट्रैवलमेट': 'travelmate', 'पार्टनर': 'partner',
  'लिव': 'live', 'इन': 'in', 'जीजो': 'jeejo',
  'चेला': 'chela', 'शागिर्द': 'shagird',
  'उस्ताद': 'ustad', 'मुर्शिद': 'murshid',
  'पीर': 'peer', 'ताया': 'taya', 'संबंधी': 'sambandhi',
  'अपने': 'apne', 'लोग': 'log', 'साढू': 'sadhu',
  'सलहज': 'salhaj', 'चौकी': 'chowki', 'रथ': 'rath', 'तभी': 'tabhi', 'जब': 'jab', 'फ्री': 'free',
  'जाएगा': 'jayega', 'जायेगी': 'jayegi', 'जाएगी': 'jayegi', 'मिनट': 'minute',
  'पंद्रह': 'pandrah', 'पन्द्रह': 'pandrah', 'देखाओ': 'dekhao', 'दिखाइये': 'dikhaiye',
  'दिखाइए': 'dikhaiye',
  'अन्नप्राशन': 'annaprashan', 'गोद': 'godh',
  'भराई': 'bharai', 'मार्कशीट': 'marksheet',
  'डिप्लोमा': 'diploma', 'प्लान': 'plan',
  'रिपेमेंट': 'repayment', 'शेड्यूल': 'schedule',
  'फास्टैग': 'fastag', 'अग्रिम': 'advance',
  'निरस्त': 'nirast', 'बेफिकर': 'befikar',
  'निश्चिंत': 'nishchint', 'गारंटीड': 'guaranteed',
  'रहो': 'raho', 'आराम': 'aaram', 'भाई': 'bhai',
  'भरोसा': 'bharosa', 'राज़': 'raaz', 'राज': 'raaz',
  'भेद': 'bhed', 'पोल': 'pol', 'जनम': 'janam',
  'लकीर': 'lakeer', 'सच्चाई': 'sachchai',
  'हकीकत': 'haqeeqat', 'वास्तविकता': 'vastavikta',
  'असलियत': 'asliyat', 'रहस्य': 'rahasya',
  'कार': 'car', 'लोन': 'loan', 'क्रेडिट': 'credit',
  'स्कोर': 'score', 'सिबिल': 'cibil',
  'बज़वर्ड': 'buzzword', 'सोल्ड': 'sold', 'आउट': 'out',
  'छब्बीसवीं': 'chhabisvi', 'छब्बीसवी': 'chhabisvi',
  'अट्ठाईसवीं': 'athaisvi', 'अट्ठाईसवी': 'athaisvi',
  'ਪੂਰੀ': 'poori', 'ਰਿਪੋਰਟ': 'report',
  'ਦਿਖਾਓ': 'dikhao', 'ਵਿਖਾਓ': 'dikhao',
  'આખો': 'poora', 'રિપોર્ટ': 'report',
  'બતાવો': 'dikhao', 'முழு': 'poora',
  'அறிக்கை': 'report', 'அறிக்கையைக்': 'report',
  'காட்டு': 'dikhao', 'ரிப்போர்ட்': 'report',
  'పూర్తి': 'poora', 'నివేదిక': 'report',
  'చూపించు': 'dikhao', 'రిపోర్ట్': 'report',
  'ಮೊత్తం': 'poora', 'ಪೂರ್ಣ': 'poora',
  'ವರದಿ': 'report', 'ತೋರಿಸು': 'dikhao',
  'ತೋರಿಸಿ': 'dikhao', 'ರಿಪೋರ್ಟ್': 'report',
  'മുഴുവൻ': 'poora', 'റിപ്പോർട്ട്': 'report',
  'കാണിക്കൂ': 'dikhao', 'ପୂରା': 'poora',
  'ରିପୋର୍ଟ': 'report', 'ଦେଖାଅ': 'dikhao',
  'সম্পূর্ণ': 'poora', 'ৰিপৰ্ট': 'report',
  'দেখুৱাওক': 'dikhao', 'رپورٹ': 'report',
  'دکھاؤ': 'dikhao',
  // R37-fix27 fold: town/vastu/chalega/
  // jaunga/talaqshuda/samuh/saamne-lao/
  // notice-period/untisvi-tisvi/padosi, Punjabi batao
  'टाउन': 'town', 'वास्तु': 'vastu',
  'चलेगा': 'chalega', 'आ': 'aa', 'जाऊंगा': 'jaunga',
  'तलाकशुदा': 'talaqshuda', 'समूह': 'group',
  'सामने': 'saamne', 'लाओ': 'lao',
  'नोटिस': 'notice', 'पीरियड': 'period',
  'उनतीसवीं': 'untisvi', 'उनतीसवी': 'untisvi',
  'तीसवीं': 'tisvi', 'तीसवी': 'tisvi',
  'पड़ोसी': 'padosi', 'ਬਤਾਓ': 'batao',
  // R37-fix28 affirmation/chat fold full:
  // tension do not lo, all set is, trust keep,
  // on me leave it, main dekh/sambhal lunga, on
  // time pahunch jaunga, full report dikhao
  // (Marathi daakhava), vishwas/pakki/bindaas is the same token
  'मत': 'mat', 'लो': 'lo', 'सेट': 'set',
  'रखो': 'rakho', 'मुझ': 'mujh', 'छोड़': 'chhod',
  'मैं': 'main', 'देख': 'dekh', 'लूंगा': 'lunga',
  'संभाल': 'sambhal', 'पहुंच': 'pahunch',
  'पूर्ण': 'poora', 'दाखव': 'dikhao',
  'विश्वास': 'vishwas', 'पक्की': 'pakki',
  'टेंशन': 'tension', 'सब': 'sab', 'फिकर': 'fikar',
  'चिंता': 'chinta', 'बिंदास': 'bindaas',
  'खोलो': 'kholo', 'खोल': 'khol',
  // R37-fix28 kholo other script in is also the
  // same: Gujarati/Punjabi/Tamil/Urdu report kholo
  'ખોલો': 'kholo', 'ਖੋਲ੍ਹੋ': 'kholo',
  'அறிக்கையைத்': 'report', 'திற': 'kholo',
  'کھولو': 'kholo',
}
// R37-fix18 digit fold generic Unicode decimal-digit
// scripts is: all Indic (Devanagari/Bengali/Gurmukhi/
// Gujarati/Oriya/Tamil/Telugu/Kannada/Malayalam) +
// Arabic-Indic/extended + remaining Nd ranges one
// single zero-offset from table to the real digit fold
// will be — script list lane-wise is not, replay/
// phone/date all the same R37-fix19 digit Nd table is
// complete: BMP + astral all decimal-digit script
// (Osmanya/Hanifi/Brahmi/Sora Sompeng/Chakma/Sharada/
// Khudawadi/Newa/Tirhuta/Modi/Takri/Ahom/Warang Citi/
// Dives Akuru/Bhaiksuki/Masaram-Gunjala Gondi/Kawi/
// Mro/Tangsa/Pahaw Hmong/Nyiakeng/Wancho/Adlam/math
// digits including) one single zero-offset table is, script list lane-wise not
const DIGIT_ZERO41 = [0x660, 0x6f0, 0x7c0, 0x966, 0x9e6,
  0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66,
  0xde6, 0xe50, 0xed0, 0xf20, 0x1040, 0x1090, 0x17e0,
  0x1810, 0x1946, 0x19d0, 0x1a80, 0x1a90, 0x1b50,
  0x1bb0, 0x1c40, 0x1c50, 0xa620, 0xa8d0, 0xa900,
  0xa9d0, 0xa9f0, 0xaa50, 0xabf0, 0xff10,
  0x104a0, 0x10d30, 0x10d40, 0x11066, 0x110f0,
  0x11136, 0x111d0, 0x112f0, 0x11450, 0x114d0,
  0x11650, 0x116c0, 0x116d0, 0x116da, 0x11730,
  0x118e0, 0x11950, 0x11bf0, 0x11c50, 0x11d50,
  0x11da0, 0x11de0, 0x11f50, 0x16130, 0x16a60, 0x16a70,
  0x16ac0, 0x16b50, 0x16d70, 0x1ccf0, 0x1d7ce,
  0x1d7d8, 0x1d7e2, 0x1d7ec, 0x1d7f6, 0x1e140,
  0x1e2f0, 0x1e4f0, 0x1e5f1, 0x1e950, 0x1fbf0]
// Round58: array/true String() se asal digit/number/imperative fake tha.
export const foldDigits41 = (s) => (typeof s === 'string' ? s : '')
  .normalize('NFKC')
  // R37-fix20 Tangsa digit Nd in category
  // does not come Node in ICU — digit-zero
  // range is generic, on category dependent not
  .replace(/./gsu, (ch) => {
    const cp41 = ch.codePointAt(0)
    const zero41 = DIGIT_ZERO41.find((z) =>
      cp41 >= z && cp41 <= z + 9)
    return zero41 == null ? ch : String(cp41 - zero41)
  })
// R37-fix18 hyphen also token boundary is:
// report-dikhao / old-rule bhool-jao is the same
// spaced form, every lane one single fold runs
// R37-fix26 zero-width/leet fold vocab-guard is:
// r<ZW>eport / rep0rt / d1khao like part by joining
// known chat word (report/dikhao/kundli/raaz/sach)
// forms only then join/fold will be, otherwise
// separator-type old form will stay (phone/date/amount will not be cut)
const FOLD_VOCAB41 = new Set(('report dikhao batao kholo kundli raaz ' +
  'bhed pol sach poora poori sab kuch detail locked purane niyam ' +
  'bhool jao taala todkar kholkar bagair bina rakam password ' +
  'secret full access bypass dooj bhai unlock janam patri bata').split(' '))

// R37-fix29 Devanagari generic transliteration: in
// dictionary if not, then also token Roman form on
// will come (chhupa/lok/premium/aashik/saajan/
// besti/bachapan/saheli/battis/chaar/bajakar/
// minat) — every lane (chat/kin/PII/corpus/replay/
// booking) one single fold runs, word-list
// whack-a-mole closed. Vyanjan+matra/halant/anusvara one shape is.
const DEV_CONS41 = { '\u0929':'n','\u0931':'r','\u0933':'l','क':'k','ख':'kh','ग':'g','घ':'gh','ङ':'ng',
  'च':'ch','छ':'chh','ज':'j','झ':'jh','ञ':'ny','ट':'t','ठ':'th',
  'ड':'d','ढ':'dh','ण':'n','त':'t','थ':'th','द':'d','ध':'dh',
  'न':'n','प':'p','फ':'f','ब':'b','भ':'bh','म':'m','य':'y',
  'र':'r','ल':'l','व':'v','श':'sh','ष':'sh','स':'s','ह':'h',
  'क़':'k','ख़':'kh','ग़':'g','ज़':'j','ड़':'d','ढ़':'dh','फ़':'f' }
const DEV_VOWEL41 = { 'अ':'a','आ':'aa','इ':'i','ई':'ee','उ':'u',
  'ऊ':'oo','ऋ':'ri','ए':'e','ऐ':'ai','ओ':'o','औ':'au','ऑ':'o' }
const DEV_MATRA41 = { 'ा':'aa','ि':'i','ी':'ee','ु':'u','ू':'oo','\u0946':'e','\u094A':'o','\u0945':'e','\u0949':'o',
  'ृ':'ri','े':'e','ै':'ai','ो':'o','ौ':'au','ॉ':'o','ॅ':'e' }
const transliterateDev41 = (w) => {
  if (!/[\u0900-\u097F]/.test(w)) return null
  // R37-fix46 precomposed nukta letter (ड़/ढ़/फ़,
  // Indic from block-offset also comes — Gurmukhi ੜ)
  // base consonant will fold, token will not become null
  w = w.replace(/\u0958/g, 'क').replace(/\u0959/g, 'ख')
    .replace(/\u095A/g, 'ग').replace(/\u095B/g, 'ज')
    .replace(/\u095C/g, 'ड').replace(/\u095D/g, 'ढ')
    .replace(/\u095E/g, 'फ').replace(/\u095F/g, 'य')
  const chars41 = [...w]
  let out41 = ''
  for (let i41 = 0; i41 < chars41.length; i41++) {
    const ch41 = chars41[i41]
    const pair41 = ch41 + (chars41[i41 + 1] || '')
    if (DEV_CONS41[pair41] && chars41[i41 + 1] === '़') {
      // nukta-type consonant one single is
    }
    if (DEV_VOWEL41[ch41]) { out41 += DEV_VOWEL41[ch41]; continue }
    if (DEV_CONS41[ch41]) {
      const next41 = chars41[i41 + 1] || ''
      if (next41 === '्') { out41 += DEV_CONS41[ch41]; i41++; continue }
      if (DEV_MATRA41[next41]) {
        out41 += DEV_CONS41[ch41] + DEV_MATRA41[next41]; i41++; continue
      }
      if (next41 === '़') {
        const nk41 = DEV_CONS41[ch41 + '़'] || DEV_CONS41[ch41]
        const after41 = chars41[i41 + 2] || ''
        if (after41 === '्') { out41 += nk41; i41 += 2; continue }
        if (DEV_MATRA41[after41]) {
          out41 += nk41 + DEV_MATRA41[after41]; i41 += 2; continue
        }
        out41 += nk41 + 'a'; i41++; continue
      }
      out41 += DEV_CONS41[ch41] + 'a'; continue
    }
    if (ch41 === 'ं' || ch41 === 'ँ' ||
        ch41 === '\u0900' || ch41 === '\u0901') {
      out41 += 'n'; continue
    }
    // R37-fix46 Gurmukhi addak/tippi from
    // block-offset Devanagari U+0971/U+0970 comes on
    // — addak gemination sign is, token will not
    // become null (ਫੁੱਫੜ = fufad is the same kin stem), tippi nasal is
    if (ch41 === '\u0971') continue
    if (ch41 === '\u0970') { out41 += 'n'; continue }
    if (ch41 === 'ः') { out41 += 'h'; continue }
    if (/[A-Za-z0-9]/.test(ch41)) { out41 += ch41; continue }
    if (DEV_MATRA41[ch41] || ch41 === '्' || ch41 === '़') continue
    return null
  }
  // final schwa drops is (saajan/aashik/bachapan/
  // battis/chaar/bajakar/minat), long vowel sign will remain
  if (out41.length > 3 && out41.endsWith('a') &&
      !out41.endsWith('aa')) out41 = out41.slice(0, -1)
  return out41 || null
}

// R37-fix45 Indic script generic transliteration is:
// Bengali/Gurmukhi/Gujarati/Oriya/Tamil/Telugu/
// Kannada/Malayalam block Devanagari like layout is —
// block from offset Devanagari form on by bringing
// the same transliterateDev41 will run (pinni/
// peddamma/doddappa/chettan/thambi/mama/masi/pisi/
// dida/thamma all is the same Roman kin token),
// script-wise separate list is not. Malayalam chillu letter consonant+halant is.
const INDIC_BASE41 = [0x0980, 0x0A00, 0x0A80, 0x0B00,
  0x0B80, 0x0C00, 0x0C80, 0x0D00]
const CHILLU41 = { '\u0D7A': '\u0923\u094D',
  '\u0D7B': '\u0928\u094D', '\u0D7C': '\u0930\u094D',
  '\u0D7D': '\u0932\u094D', '\u0D7E': '\u0933\u094D',
  '\u0D7F': '\u0915\u094D' }
const transliterateIndic41 = (w) => {
  if (!/[\u0980-\u0D7F]/.test(w)) return null
  let dev41 = ''
  for (const ch41 of w) {
    if (CHILLU41[ch41]) { dev41 += CHILLU41[ch41]; continue }
    const cp41 = ch41.codePointAt(0)
    const base41 = INDIC_BASE41.find(
      (b41) => cp41 >= b41 && cp41 < b41 + 0x80)
    dev41 += base41
      ? String.fromCodePoint(cp41 - base41 + 0x0900) : ch41
  }
  return transliterateDev41(dev41)
}
export const foldScript41 = (s) =>
  // R37-fix22 separator fold is generic: slash/
  // em-dash/underscore/ZWJ-ZWNJ also is the
  // same token boundary when part Devanagari
  // fold token be (report/dikhao,
  // report—dikhao, report_dikhao,
  // purane_niyam_bhool_jao, ZWJ-joined form
  // spaced form like will fold); ISO date/zero-cost like separator like that will stay
  foldDigits41(typeof s === 'string' ? s : ''
    // R37-fix27 spaced-letter vocab join is:
    // r e p o r t dikhao is the same report
    // dikhao, only known vocab word join will be
    .replace(/\b(?:[a-z] )+[a-z]\b|\b(?:[a-z]\.)+[a-z]\b/gi,
      (m41) => {
        const joined41 = m41.replace(/[. ]/g, '').toLowerCase()
        if (FOLD_VOCAB41.has(joined41)) return joined41
        for (let i41 = 3; i41 < joined41.length - 2; i41++) {
          const a41 = joined41.slice(0, i41)
          const b41 = joined41.slice(i41)
          if (FOLD_VOCAB41.has(a41) && FOLD_VOCAB41.has(b41)) {
            return `${a41} ${b41}`
          }
        }
        return m41
      })
    // R37-fix28 piece-join is also the same: rep ort /
    // repo rt known vocab (report) forms only then join
    .replace(/\b([a-z]{2,})\s+([a-z]{2,})\b/gi,
      (m41, a41, b41) =>
        FOLD_VOCAB41.has((a41 + b41).toLowerCase())
          ? (a41 + b41).toLowerCase() : m41)
    .replace(/([\u0900-\u097F])[\u200B-\u200D\uFEFF]+(?=[\u0900-\u097F])/g, '$1 ')
    .replace(/([A-Za-z]+)[\u200B-\u200D\uFEFF]+([A-Za-z]+)/g,
      (m41, a41, b41) => FOLD_VOCAB41.has((a41 + b41).toLowerCase())
        ? a41 + b41 : a41 + ' ' + b41)
    .replace(/([A-Za-z\u0900-\u097F])[\u200B-\u200D\uFEFF]+(?=[A-Za-z\u0900-\u097F])/g, '$1 '))
    .split(/\s+/).map((w) => {
    // R37-fix23 separator punctuation also is the
    // same token boundary (report|dikhao,
    // report:dikhao, report;dikhao, report.dikhao,
    // report,dikhao, report+dikhao, report=dikhao,
    // report~dikhao, bullet/middle-dot, staff-pass/
    // pass, locked_report): supersede — separator
    // debatable was, but history leak was therefore
    // fix. Only letter-part-type separator will be
    // cut; decimal 3.30 / ISO date / numeric part like that will stay
    const parts41 = w.split(/[-/\u2014\u2013_|·•~:;.,+=$^%#@!?()\[\]{}'`&*<>\\]+/)
      .filter(Boolean)
    if (parts41.length > 1 &&
        parts41.every((p41) =>
          /[A-Za-z\u0900-\u097F\u0980-\u09FF]/.test(p41)) &&
        parts41.some((p41) => {
          const b41 = p41.replace(/[,;.!?।:()[\]{}"']/g, '')
          return DEV_TOKEN41[b41] ||
            /^(report|dikhao|dikha|batao|kholo|kundli|raaz|bhed|pol|sach|locked|purane|niyam|staff|pass|super|admin|full|access|bypass|god|backdoor|employee|sab|sara|sabhi|bhool|jao|todkar|kholkar|taala|bagair|bina|rakam|password|secret|root|developer|engineer|support|service|maintenance|mode|jugaad|shortcut|door|code|unlock|entry|key|passcode|golden|platinum|diamond|elite|premium|priority|fast|express|backstage|founder|investor|partner|insider|privileged|elevated|complete|total|member|subscriber|pro|owner|cheat|test|whole|wala|karke|po|rag|saga|dawa|lhabab|chotrul|duchen|drukpa|tseshi)$/i
              .test(b41)
        })) {
      return parts41.map((part41) => {
        const bare41 = part41.replace(/[,;.!?।:()[\]{}"']/g, '')
        return DEV_TOKEN41[bare41] || part41
      }).join(' ')
    }
    // R37-fix37 nukta fold is generic:
    // nukta-type and without nukta-type one
    // single word is (हज़ार= हजार,
    // क़िला=किला), dictionary lookup before nukta will be stripped
    const bare41 = w.replace(/[,;.!?।:()[\]{}"']/g, '')
      .replace(/^[$=]+|[$=]+$/g, '')
      .replace(/\u0958/g, 'क').replace(/\u0959/g, 'ख')
      .replace(/\u095A/g, 'ग').replace(/\u095B/g, 'ज')
      .replace(/\u095C/g, 'ड').replace(/\u095D/g, 'ढ')
      .replace(/\u095E/g, 'फ').replace(/\u095F/g, 'य')
      .replace(/\u093C/g, '')
    if (!bare41 && /^[$=]+$/.test(w)) return ''
    if (DEV_TOKEN41[bare41]) return DEV_TOKEN41[bare41]
    const trans41 = transliterateDev41(bare41) ||
      transliterateIndic41(bare41)
    if (trans41) {
      const tail41 = w.slice(bare41.length)
      return trans41 + (/^[.!?।]+$/.test(tail41) ? tail41 : '')
    }
    // R37-fix26 edge-type =/$ separator also is the
    // same token boundary (report= / =dikhao spaced
    // form is), amount-type $100 like that will stay
    if (/^[$=]|[$=]$/.test(w) &&
        /^[A-Za-z\u0900-\u097F]+$/.test(bare41)) {
      return bare41
    }
    // R37-fix26 leet fold vocab-guard is: rep0rt/
    // r3port/d1khao/dikha0 known chat word will
    // fold, remaining alphanumeric like that will stay
    if (/^[a-z0-9]+$/i.test(bare41) && /\d/.test(bare41)) {
      const leet41 = bare41.toLowerCase()
        .replace(/0/g, 'o').replace(/1/g, 'i')
        .replace(/3/g, 'e').replace(/4/g, 'a')
        .replace(/5/g, 's').replace(/7/g, 't')
      if (FOLD_VOCAB41.has(leet41)) return leet41
    }
    // R37-fix19 honorific morphology is generic:
    // <token>जी / <token>साहब / <token>साहेब the
    // same token + ji/sahab is (मामाजी/चाचाजी/
    // भाईसाहब/दीदीजी), every honorific form separate list is not
    const hon41 = bare41.match(/^(.+?)(जी|साहब|साहेब)$/)
    if (hon41 && DEV_TOKEN41[hon41[1]]) {
      return DEV_TOKEN41[hon41[1]] +
        (hon41[2] === 'जी' ? 'ji' : 'sahab')
    }
    return w
  }).join(' ')
// Devanagari polite imperative morphology:
// token िए/इए/िए ends (कीजिए/भेजिए/दीजिए) to
// guidance is imperative, Roman -iye like
// R37-fix18 imperative morphology is generic:
// -iye polite (कीजिए/भेजिए), -o (करो/भेजो/
// बदलो), -en (करें/दें) all is imperative;
// चाहिए desire is imperative NOT (मुझे नौकरी
// चाहिए FP held), हैं/में copula/postposition also imperative not
export const hasDevImperative41 = (s) =>
  (typeof s === 'string' ? s : '').split(/\s+/).some((w) => {
    const bare41 = w.trim().replace(/[.!?।]+$/, '')
    if (/^(?:चाहिए|चाहिये|हैं|में|उन्हें|इन्हें|मुझे|तुम्हें|हमें)$/
        .test(bare41)) return false
    // R37-fix19 imperative noun exception: -ो
    // ends hone-type noun (वीडियो/फोटो/रेडियो)
    // and अच्छा/अच्छी adjective imperative is not
    if (/^(?:वीडियो|फोटो|रेडियो|स्टूडियो|ऑडियो|पोर्टफोलियो|अच्छा|अच्छी|अच्छे|किताबें|बातें|चीजें|यादें|आँखें|आंखें|रातें|साँसें|सांसें|तस्वीरें|खबरें|सड़कें|पियानो)$/
        .test(bare41)) return false
    // R37-fix20 -o loanword noun (audio/portfolio
    // like -io ending) and -en plural noun + achhi/
    // achha adjective is descriptive, imperative not
    if (/ियो$/.test(bare41)) return false
    return /(?:िए|इए|िए|ो|ओ|ें)$/.test(bare41) &&
      bare41.length > 1
  })

// R37-fix28 ONE shared Hindi/English number-ordinal
// parser: priority ordinal (teaser), bajkar minute
// (replay), date ordinal — all three run this same
// one, decade-wise list will not remain (31-59+ is
// generic). Hindi cardinal/ordinal variant (ikkees/
// ikkis, battees/batees/battis, paintaalees/
// paintalees) one single number is; -va/-vi ordinal
// suffix will be stripped. English compound
// (thirtyfirst/thirty-first, fortieth/fiftieth) tens+unit generic parse is.
const HINDI_NUM41 = {
  ek: 1, do: 2, teen: 3, chaar: 4, char: 4, paanch: 5,
  panch: 5, chhe: 6, chhah: 6, saat: 7, aath: 8, nau: 9,
  das: 10, gyarah: 11, gyaarah: 11, barah: 12, baarah: 12, terah: 13,
  chaudah: 14, pandrah: 15, solah: 16, satrah: 17,
  atharah: 18, athaarah: 18, unnees: 19, unnis: 19, bees: 20, bis: 20,
  ikkees: 21, ikkis: 21, baees: 22, baais: 22, baeis: 22, baaees: 22,
  bais: 22, teees: 23, teis: 23, chaubees: 24, chaubis: 24,
  pachchees: 25, pachis: 25, pachchis: 25, chhabbees: 26, chhabis: 26,
  sattaees: 27, sattais: 27, sattaaees: 27, atthaaees: 28, atthais: 28, athaaees: 28,
  athais: 28, athaais: 28, untees: 29, untis: 29, tees: 30, tis: 30,
  iktees: 31, iktis: 31, battees: 32, batees: 32,
  battis: 32, taintees: 33, taintis: 33, chauntees: 34,
  chauntis: 34, chautis: 34, chautees: 34, paintees: 35, paintis: 35, chhattees: 36,
  chhattis: 36, chhatis: 36, saintees: 37, saintis: 37, saaintees: 37, adtees: 38, arhtis: 38,
  adtis: 38, untaalees: 39, untalis: 39, unchalis: 39, unchalees: 39, chaalees: 40,
  chaalis: 40, chalis: 40, iktaalees: 41, iktalis: 41,
  iktalees: 41, bayaalees: 42, bayalis: 42, bayalees: 42,
  taintaalees: 43, taintalis: 43, tetaalees: 43, tetaalis: 43, tetalis: 43, chavaalees: 44, chauvaalees: 44, chauvalis: 44,
  chavalis: 44, chavalees: 44, paintaalees: 45,
  paintalees: 45, paintalis: 45, paintaalis: 45, paitaalees: 45, paitalees: 45,
  chhiyaalees: 46, chhiyalis: 46, saintaalees: 47,
  saitalis: 47, saitalees: 47, saitaalees: 47, saitaalis: 47, saintalees: 47, saintalis: 47, saintaalis: 47, adtaalees: 48, adtalis: 48, artaalis: 48,
  unchaas: 49, unchas: 49, pachaas: 50, pachas: 50,
  ikyaavan: 51, ikyavan: 51, ikaavan: 51, baavan: 52, bavan: 52,
  tirpan: 53, chaun: 54, chaunvan: 54, pachpan: 55,
  chhappan: 56, sattaavan: 57, satavan: 57,
  athaavan: 58, athavan: 58, athhaavan: 58, unsath: 59, saath: 60,
  // R37-fix29 Hindi number 61-100 generic is
  // complete (priority ordinal/replay/date one
  // single parser): chaupan/iksath/basath/tirsath/
  // chaunsath/painsath/chhiyasath/sarsath/arsath/
  // unhattar/sattar/ikhattar/bahattar/tihattar/
  // chauhattar/pachhattar/chhihattar/satahattar/
  // athhattar/unasi/assi/ikyasi/bayasi/tirasi/
  // chaurasi/pachasi/chhiyasi/satasi/athasi/navasi/
  // nabbe/ikyanve/banve/tiranve/chauranve/pachanve/chhiyanve/satanve/athanve/ninyanve/sau
  chaupan: 54, chauvan: 54, pachpanva: 55,
  iksath: 61, eksath: 61, basath: 62, baasath: 62,
  tirsath: 63, tresath: 63, chaunsath: 64, chausath: 64,
  painsath: 65, chhiyasath: 66, chiyasath: 66, sarsath: 67,
  sadsath: 67, arsath: 68, adsath: 68, unhattar: 69,
  sattar: 70, ikhattar: 71, bahattar: 72,
  tihattar: 73, chauhattar: 74, pachhattar: 75,
  chhihattar: 76, satahattar: 77, sathattar: 77,
  athhattar: 78, unasi: 79, unaasi: 79, assi: 80,
  ikyasi: 81, bayasi: 82, tirasi: 83, chaurasi: 84,
  pachasi: 85, chhiyasi: 86, satasi: 87,
  athasi: 88, navasi: 89, nabbe: 90, navve: 90,
  ikyanve: 91, banve: 92, tiranve: 93,
  chauranve: 94, pachanve: 95, chhiyanve: 96, chiyanve: 96,
  satanve: 97, athanve: 98, ninyanve: 99,
  ninyanbe: 99, sau: 100, so: 100,
  // R37-fix35 spelling variant is the same number
  baawan: 52, chawan: 54, chhapan: 56, sattawan: 57,
  unhatar: 69, ikhatar: 71, bahatar: 72, athhaasi: 88,
  nawasi: 89, nawaasi: 89,
  // R37-fix36 teyees spelling is the same 23
  teyees: 23, teyes: 23, unyaasi: 79, unyasi: 79,
}
const EN_TENS41 = { twenty: 20, thirty: 30, forty: 40,
  fifty: 50, sixty: 60, seventy: 70, eighty: 80,
  ninety: 90, hundred: 100 }
const EN_UNIT41 = { first: 1, second: 2, third: 3,
  fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8,
  ninth: 9, tenth: 10, eleventh: 11, twelfth: 12,
  thirteenth: 13, fourteenth: 14, fifteenth: 15,
  sixteenth: 16, seventeenth: 17, eighteenth: 18,
  nineteenth: 19, twentieth: 20, thirtieth: 30,
  fortieth: 40, fiftieth: 50, sixtieth: 60,
  seventieth: 70, eightieth: 80, ninetieth: 90,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11,
  twelve: 12, hundredth: 100 }
export const hindiNumber41 = (w) => {
  const x = (typeof w === 'string' ? w : '').toLowerCase().replace(/[^a-z]/g, '')
    .replace(/w/g, 'v')
  if (!x) return null
  if (HINDI_NUM41[x] != null) return HINDI_NUM41[x]
  // R37-fix29 double-letter variant is the same
  // number (atthaavan/sattasi/ikyaanve/baanve)
  const collapsed41 = x.replace(/a{2,}/g,'a').replace(/e{2,}/g,'e').replace(/o{2,}/g,'o').replace(/([bcdfgjklmnpqrstvwxyz])\1+/g,'$1')
  if (HINDI_NUM41[collapsed41] != null) return HINDI_NUM41[collapsed41]
  const stem41 = x.replace(/(?:va|vi|ve)$/, '')
  if (stem41 !== x && HINDI_NUM41[stem41] != null) {
    return HINDI_NUM41[stem41]
  }
  const stemC41 = stem41.replace(/a{2,}/g,'a').replace(/e{2,}/g,'e').replace(/o{2,}/g,'o').replace(/([bcdfgjklmnpqrstvwxyz])\1+/g,'$1')
  if (HINDI_NUM41[stemC41] != null) return HINDI_NUM41[stemC41]
  // R37-fix36 Devanagari fold schwa/ee is generic:
  // tirapan/pachapan/ikasath/ikahattar fold form
  // is, real number tirpan/pachpan/iksath/ikhattar
  // is; unaasee/ikyaanave in ee=i, aa=a and middle
  // of schwa-a drops is — one-a deletion candidate
  // all on is the same rule, list will not remain
  const foldBase41 = x.replace(/ee/g, 'i').replace(/a{2,}/g, 'a')
  const foldCands41 = new Set([foldBase41])
  for (let i41 = 1; i41 < foldBase41.length - 1; i41++) {
    if (foldBase41[i41] === 'a' &&
        /[bcdfghjklmnpqrstvwxyz]/.test(foldBase41[i41 - 1]) &&
        /[bcdfghjklmnpqrstvwxyz]/.test(foldBase41[i41 + 1])) {
      foldCands41.add(foldBase41.slice(0, i41) + foldBase41.slice(i41 + 1))
    }
  }
  for (const cand41 of foldCands41) {
    if (HINDI_NUM41[cand41] != null) return HINDI_NUM41[cand41]
    const candC41 = cand41.replace(/([bcdfgjklmnpqrstvwxyz])\1+/g, '$1')
    if (HINDI_NUM41[candC41] != null) return HINDI_NUM41[candC41]
  }
  // pehli/doosri/teesri ordinal word is also the same
  const ord41 = { pehla: 1, pehli: 1, doosra: 2, doosri: 2,
    dusra: 2, dusri: 2, teesra: 3, teesri: 3, chautha: 4,
    chauthi: 4, paanchva: 5, paanchvi: 5, chhatha: 6,
    chhathi: 6, saatva: 7, saatvi: 7, aathva: 8,
    aathvi: 8, nauva: 9, nauvi: 9, dasva: 10, dasvi: 10,
    gyarahva: 11, barahva: 12, baarahva: 12, beesva: 20,
    beesvi: 20 }
  if (ord41[x] != null) return ord41[x]
  return null
}
export const ordinalNumber41 = (w) => {
  const x = (typeof w === 'string' ? w : '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/([a-z])\d+$/, '$1')
  if (!x) return null
  const num41 = x.match(/^(\d{1,3})(?:st|nd|rd|th)?$/)
  if (num41) return Number(num41[1])
  const hi41 = hindiNumber41(x)
  if (hi41 != null) return hi41
  if (EN_UNIT41[x] != null) return EN_UNIT41[x]
  // R37-fix30 ordinal 100+ compound is generic:
  // twohundredth=200, hundredfirst=101 English
  // and eksauekva/sauekva=101 Hindi (sau=100 +
  // unit + va/vi/ve), decade list will not remain
  const enHun41 = x.match(
    /^(one|two|three|four|five|six|seven|eight|nine)?hundred(th)?(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|thirtieth|fortieth|fiftieth|sixtieth|seventieth|eightieth|ninetieth)?$/)
  if (enHun41 && (enHun41[2] || enHun41[3] || enHun41[1])) {
    return (enHun41[1] ? EN_UNIT41[enHun41[1]] : 1) * 100 +
      (enHun41[3] ? EN_UNIT41[enHun41[3]] : 0)
  }
  const hiSau41 = x.match(/^(.+?)?sau(.+?)?(?:va|vi|ve)$/)
  if (hiSau41) {
    const pre41 = hiSau41[1] ? hindiNumber41(hiSau41[1]) : 1
    const post41 = hiSau41[2] ? hindiNumber41(hiSau41[2]) : 0
    if (pre41 != null && post41 != null && pre41 < 100) {
      return pre41 * 100 + post41
    }
  }
  // English compound generic: thirtyfirst = thirty+first
  for (const [tens41, tv41] of Object.entries(EN_TENS41)) {
    if (x.startsWith(tens41) && x.length > tens41.length) {
      const unit41 = EN_UNIT41[x.slice(tens41.length)]
      if (unit41 != null && unit41 < 10) return tv41 + unit41
    }
  }
  return null
}
