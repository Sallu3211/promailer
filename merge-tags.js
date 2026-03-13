/**
 * Replace merge tags in email subject/body
 * Supported: {{first_name}}, {{last_name}}, {{email}},
 *            {{company}}, {{phone}}, {{custom1}}, {{custom2}}
 */
export function replaceMergeTags(text, contact) {
  if (!text || !contact) return text

  return text
    .replace(/{{first_name}}/gi, contact.first_name || '')
    .replace(/{{last_name}}/gi,  contact.last_name  || '')
    .replace(/{{full_name}}/gi,  [contact.first_name, contact.last_name].filter(Boolean).join(' '))
    .replace(/{{email}}/gi,      contact.email      || '')
    .replace(/{{company}}/gi,    contact.company    || '')
    .replace(/{{phone}}/gi,      contact.phone      || '')
    .replace(/{{custom1}}/gi,    contact.custom1    || '')
    .replace(/{{custom2}}/gi,    contact.custom2    || '')
}
