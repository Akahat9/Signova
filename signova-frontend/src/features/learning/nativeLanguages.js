export const TIER1_SPOKEN_LANGUAGES = Object.freeze([
  { id: 'English', label: 'English', nativeLabel: 'English', locale: 'en-IN' },
  { id: 'Hindi', label: 'Hindi', nativeLabel: 'हिन्दी', locale: 'hi-IN' },
  { id: 'Marathi', label: 'Marathi', nativeLabel: 'मराठी', locale: 'mr-IN' },
  { id: 'Bengali', label: 'Bengali', nativeLabel: 'বাংলা', locale: 'bn-IN' },
  { id: 'Tamil', label: 'Tamil', nativeLabel: 'தமிழ்', locale: 'ta-IN' },
  { id: 'Telugu', label: 'Telugu', nativeLabel: 'తెలుగు', locale: 'te-IN' },
]);

const NATIVE_SIGN_TRANSLATIONS = Object.freeze({
  hello: {
    Hindi: 'नमस्ते (Namaste)',
    Marathi: 'नमस्कार (Namaskar)',
    Bengali: 'নমস্কার (Nomoshkar)',
    Tamil: 'வணக்கம் (Vanakkam)',
    Telugu: 'నమస్కారం (Namaskaram)',
  },
  help: {
    Hindi: 'मदद (Madad)',
    Marathi: 'मदत (Madat)',
    Bengali: 'সাহায্য (Shahajjo)',
    Tamil: 'உதவி (Udhavi)',
    Telugu: 'సహాయం (Sahayam)',
  },
  'thank you': {
    Hindi: 'धन्यवाद (Dhanyavaad)',
    Marathi: 'धन्यवाद (Dhanyavaad)',
    Bengali: 'ধন্যবাদ (Dhonnobad)',
    Tamil: 'நன்றி (Nandri)',
    Telugu: 'ధన్యవాదాలు (Dhanyavadalu)',
  },
  yes: {
    Hindi: 'हाँ (Haan)',
    Marathi: 'होय (Hoy)',
    Bengali: 'হ্যাঁ (Hya)',
    Tamil: 'ஆம் (Aam)',
    Telugu: 'అవును (Avunu)',
  },
  no: {
    Hindi: 'नहीं (Nahi)',
    Marathi: 'नाही (Nahi)',
    Bengali: 'না (Na)',
    Tamil: 'இல்லை (Illai)',
    Telugu: 'కాదు (Kaadu)',
  },
  water: {
    Hindi: 'पानी (Paani)',
    Marathi: 'पाणी (Paani)',
    Bengali: 'জল (Jol)',
    Tamil: 'தண்ணீர் (Thanneer)',
    Telugu: 'నీరు (Neeru)',
  },
  sorry: {
    Hindi: 'माफ़ कीजिए (Maaf kijiye)',
    Marathi: 'माफ करा (Maaf kara)',
    Bengali: 'দুঃখিত (Dukkhito)',
    Tamil: 'மன்னிக்கவும் (Mannikkavum)',
    Telugu: 'క్షమించండి (Kshaminchandi)',
  },
  please: {
    Hindi: 'कृपया (Kripaya)',
    Marathi: 'कृपया (Kripaya)',
    Bengali: 'দয়া করে (Doya kore)',
    Tamil: 'தயவுசெய்து (Thayavu seithu)',
    Telugu: 'దయచేసి (Dayachesi)',
  },
  'are you okay?': {
    Hindi: 'क्या आप ठीक हैं?',
    Marathi: 'तुम्ही ठीक आहात का?',
    Bengali: 'আপনি কি ঠিক আছেন?',
    Tamil: 'நீங்கள் நலமாக இருக்கிறீர்களா?',
    Telugu: 'మీరు బాగున్నారా?',
  },
  'my name is': {
    Hindi: 'मेरा नाम है',
    Marathi: 'माझे नाव आहे',
    Bengali: 'আমার নাম',
    Tamil: 'என் பெயர்',
    Telugu: 'నా పేరు',
  },
  home: {
    Hindi: 'घर (Ghar)',
    Marathi: 'घर (Ghar)',
    Bengali: 'বাড়ি (Bari)',
    Tamil: 'வீடு (Veedu)',
    Telugu: 'ఇల్లు (Illu)',
  },
  family: {
    Hindi: 'परिवार (Parivaar)',
    Marathi: 'कुटुंब (Kutumb)',
    Bengali: 'পরিবার (Poribar)',
    Tamil: 'குடும்பம் (Kudumbam)',
    Telugu: 'కుటుంబం (Kutumbam)',
  },
  friend: {
    Hindi: 'दोस्त (Dost)',
    Marathi: 'मित्र (Mitra)',
    Bengali: 'বন্ধু (Bondhu)',
    Tamil: 'நண்பர் (Nanbar)',
    Telugu: 'స్నేహితుడు (Snehitudu)',
  },
  goodbye: {
    Hindi: 'अलविदा (Alvida)',
    Marathi: 'निरोप (Nirop)',
    Bengali: 'বিদায় (Biday)',
    Tamil: 'போய் வருகிறேன்',
    Telugu: 'వెళ్ళి వస్తాను',
  },
});

export function translateSignText(phrase, language = 'English') {
  const cleanPhrase = String(phrase || '').trim();
  if (!cleanPhrase || language === 'English') return cleanPhrase;
  const entry = NATIVE_SIGN_TRANSLATIONS[cleanPhrase.toLowerCase()];
  if (entry && entry[language]) {
    return entry[language];
  }
  return cleanPhrase;
}
