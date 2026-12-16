import { MessageCircle } from 'lucide-react-native';
import { remindOnWhatsApp, reminderText } from '../../lib/remind';
import { useApp } from '../../lib/session';
import { Button, useDateLabel } from '../../ui/kit';

/* "Remind on WhatsApp": opens the customer's chat with the amount due already written. Only for money owed to you. */
export function RemindButton({ name, phone, amount, number, since }: { name: string; phone?: string | null; amount: number | string; number?: string | null; since?: string | null }) {
  const { me, t, colors, language } = useApp();
  const sinceLabel = useDateLabel(since ?? null, true);
  return <Button variant="quiet" icon={<MessageCircle size={18} color={colors.ink}/>} title={t('Remind on WhatsApp', 'WhatsApp मा सम्झाउनुहोस्')}
    accessibilityLabel={t(`Remind ${name} on WhatsApp about the payment due`, `${name} लाई WhatsApp मा बाँकी भुक्तानी सम्झाउनुहोस्`)}
    onPress={() => remindOnWhatsApp(phone, reminderText({ name, amount, number, since: since ? sinceLabel : null, company: me.company.name, language }))}/>;
}
