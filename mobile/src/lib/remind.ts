import { Linking, Share } from 'react-native';
import { npr } from './format';

/*
 * A polite payment reminder, the way shopkeepers already chase dues: a WhatsApp message with the amount in it.
 * Nothing is sent by the app; WhatsApp opens with the text ready and the person presses send themselves.
 */
export function reminderText(o: { name: string; amount: number | string; number?: string | null; since?: string | null; company: string; language: 'en' | 'ne' }) {
  const amount = npr(o.amount);
  if (o.language === 'ne') {
    return `नमस्ते ${o.name}, ${o.number ? `बिल ${o.number} को ` : ''}${amount} बाँकी छ${o.since ? ` (${o.since} देखि)` : ''}। सुविधा हुँदा भुक्तानी गरिदिनुहोला। धन्यवाद, ${o.company}`;
  }
  return `Namaste ${o.name}, ${amount} is due${o.number ? ` on bill ${o.number}` : ''}${o.since ? ` since ${o.since}` : ''}. Please pay when you can. Thank you, ${o.company}`;
}

/* Nepal mobile numbers are 10 digits starting with 9; WhatsApp wants the country code in front. */
export function whatsappNumber(phone?: string | null) {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (/^9\d{9}$/.test(digits)) return `977${digits}`;
  if (/^9779\d{9}$/.test(digits)) return digits;
  return digits.length >= 10 ? digits : '';
}

export function whatsappLink(phone: string | null | undefined, text: string) {
  const to = whatsappNumber(phone);
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

/* Opens WhatsApp at the customer's chat. Without a usable number, the share sheet lets them pick the chat. */
export async function remindOnWhatsApp(phone: string | null | undefined, text: string) {
  if (whatsappNumber(phone)) {
    try { await Linking.openURL(whatsappLink(phone, text)); return; } catch { /* fall through to the share sheet */ }
  }
  await Share.share({ message: text });
}
