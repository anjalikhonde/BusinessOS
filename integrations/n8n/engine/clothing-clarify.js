/*
  BUSINESSOS — ClothingOS clarification (workflow 08, node "Clarify: Missing Variants")

  Two different kinds of missing information share this branch:
  - ready-made garments need a size and colour
  - custom/tailored garments need four body measurements

  Only one missing field is requested per turn so a customer can answer
  naturally ("M", "in blue", "38 inches") without a form-like wall of text.
*/

const msg = $json || {};
const language = String(msg.language || 'en');
const variants = Array.isArray(msg.missingVariants) ? msg.missingVariants : [];
const measurements = Array.isArray(msg.missingMeasurements) ? msg.missingMeasurements : [];

const intro = {
  en: 'I need a little more detail for your clothing order:',
  hi: 'आपके कपड़ों के ऑर्डर के लिए थोड़ी और जानकारी चाहिए:',
  hinglish: 'Aapke clothing order ke liye thodi aur detail chahiye:',
  mr: 'तुमच्या कपड्यांच्या ऑर्डरसाठी थोडी अधिक माहिती हवी आहे:'
};

const measurementIntro = {
  en: 'This is a custom tailored item. Please share your measurement for',
  hi: 'यह कस्टम सिलाई का आइटम है। कृपया माप बताइए:',
  hinglish: 'Ye custom tailoring item hai. Please measurement bata dijiye:',
  mr: 'हे कस्टम टेलरिंग आयटम आहे. कृपया माप सांगा:'
};

const unitLabel = (msg.measurements && msg.measurements.unit === 'cm') ? 'cm' : 'inches';
const issues = [];

for (const missing of measurements) {
  const labels = { chestBust: 'chest/bust', waist: 'waist', hips: 'hips', shoulder: 'shoulder' };
  issues.push(`• ${measurementIntro[language] || measurementIntro.en} ${labels[missing.field] || missing.field} (${unitLabel})`);
}

for (const v of variants) {
  if (v.reason === 'out_of_stock') {
    issues.push(`• ${v.product.name} (${v.size}/${v.colour}) is out of stock. Available sizes: ${v.product.availableSizes.join(', ')}. Available colours: ${v.product.availableColours.join(', ')}.`);
  } else {
    issues.push(`• ${v.product.name}: please specify ${v.missing}. Available sizes: ${v.product.availableSizes.join(', ')}. Available colours: ${v.product.availableColours.join(', ')}.`);
  }
}

let responseText = `${intro[language] || intro.en}\n\n${issues.join('\n')}`;
if (measurements.length > 0) {
  responseText += `\n\nYou can reply with one value at a time, for example "38 ${unitLabel}".`;
} else {
  responseText += '\n\nPlease provide the missing information.';
}

return [{
  json: {
    ...msg,
    action: 'send_response',
    responseText,
    needsConfirmation: false,
    conversationState: measurements.length > 0 ? 'COLLECTING_MEASUREMENTS' : 'COLLECTING_VARIANTS'
  }
}];
