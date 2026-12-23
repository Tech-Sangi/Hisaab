import { Children, useEffect, useMemo, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Animated, Easing, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet,
  Switch as RNSwitch, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, Stack, useCanGoBack } from 'expo-router';
import type { UseQueryResult } from '@tanstack/react-query';
import { AlertTriangle, Check, ChevronDown, ChevronLeft, ChevronRight, Info, Search, X } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useSession } from '../lib/session';
import { api, ApiError } from '../lib/api';
import { adLabel, bsLabel, initials, npr } from '../lib/format';
import { useTabInset } from './tabInset';
import { avatarTones, fonts, radius, space, type as scale, weights } from './theme';
import { useQuery } from '@tanstack/react-query';

type Weight = 'regular' | 'medium' | 'semibold' | 'bold' | 'heavy';
type Size = keyof typeof scale;

/* Text in the right family for the language. Figures use the system font with tabular digits so money lines up. */
export function Txt({ children, size = 'body', weight = 'regular', color, style, numeric, numberOfLines, center, selectable, accessibilityRole }: {
  children: ReactNode; size?: Size; weight?: Weight; color?: string; style?: StyleProp<TextStyle>; numeric?: boolean; numberOfLines?: number; center?: boolean; selectable?: boolean; accessibilityRole?: 'header' | 'text' | 'link';
}) {
  const { language, colors } = useSession();
  const face = numeric ? 'en' : language;
  const family = fonts[face][weight];
  const s = scale[size];
  return <Text accessibilityRole={accessibilityRole} selectable={selectable} numberOfLines={numberOfLines} maxFontSizeMultiplier={1.6}
    style={[{ fontFamily: family, fontWeight: face === 'en' ? weights[weight] : undefined, fontSize: s.size, lineHeight: language === 'ne' && !numeric ? s.line + 4 : s.line, color: color ?? colors.ink }, numeric && { fontVariant: ['tabular-nums'] }, center && { textAlign: 'center' }, style]}>{children}</Text>;
}

export function Screen({ children, refreshing, onRefresh, padded = true, footer, scroll = true, keyboard = false }: {
  children: ReactNode; refreshing?: boolean; onRefresh?: () => void; padded?: boolean; footer?: ReactNode; scroll?: boolean; keyboard?: boolean;
}) {
  const { colors } = useSession();
  const insets = useSafeAreaInsets();
  const tabInset = useTabInset();
  const body = scroll
    ? <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[padded && { padding: space.lg, gap: space.lg }, { paddingBottom: tabInset ? tabInset + space.lg : (footer ? space.lg : insets.bottom + space.xxl) }]}
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.forest} colors={[colors.forest]}/> : undefined}>{children}</ScrollView>
    : <View style={[{ flex: 1 }, padded && { padding: space.lg }, tabInset > 0 && { paddingBottom: tabInset }]}>{children}</View>;
  const content = <View style={{ flex: 1, backgroundColor: colors.paper }}>{body}{footer && <View style={{ paddingBottom: insets.bottom }}>{footer}</View>}</View>;
  return keyboard ? <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>{content}</KeyboardAvoidingView> : content;
}

/*
 * The screen's title bar, handed to the platform's own navigation bar (see ui/nav.tsx) instead of being drawn
 * here: native back button and swipe-back, large titles on the top level of a tab that shrink into the bar as
 * you scroll (iOS), and the Material top app bar on Android. A subtitle sits under the small title.
 */
export function Header({ title, subtitle, back = true, actions, large }: { title: string; subtitle?: string; back?: boolean; actions?: ReactNode; large?: boolean; titleSize?: Size }) {
  const { colors, t } = useSession();
  const canGoBack = useCanGoBack();
  const orphan = back && !canGoBack;
  return <Stack.Screen options={{
    title,
    headerLargeTitle: !!large,
    headerBackVisible: back && !orphan,
    headerRight: actions ? () => <View style={{ flexDirection: 'row', alignItems: 'center' }}>{actions}</View> : undefined,
    headerLeft: orphan ? () => <IconButton label={t('Go home', 'गृहमा जानुहोस्')} onPress={() => router.replace('/')}><ChevronLeft size={26} color={colors.link}/></IconButton> : undefined,
    headerTitle: subtitle && !large ? () => <View style={{ alignItems: Platform.OS === 'ios' ? 'center' : 'flex-start', maxWidth: 240 }}>
      <Txt size="heading" weight="semibold" numberOfLines={1} accessibilityRole="header">{title}</Txt>
      <Txt size="tiny" color={colors.muted} numberOfLines={1}>{subtitle}</Txt>
    </View> : undefined,
  }}/>;
}

export function Card({ children, style, onPress, accessibilityLabel, tone }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; accessibilityLabel?: string; tone?: 'plain' | 'mint' | 'forest' }) {
  const { colors } = useSession();
  const bg = tone === 'forest' ? colors.forest : tone === 'mint' ? colors.mint : colors.card;
  const outline = false; // iOS grouped cells have no outline in either mode; the surface colour separates them.
  const base: ViewStyle = { backgroundColor: bg, borderRadius: radius.lg, borderCurve: 'continuous', padding: space.lg, borderWidth: outline ? StyleSheet.hairlineWidth : 0, borderColor: colors.rule2, gap: space.sm };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} android_ripple={{ color: colors.rule2 }} style={({ pressed }) => [base, pressed && Platform.OS !== 'android' && { backgroundColor: tone === 'forest' ? colors.forestPressed : colors.paper3 }, style]}>{children}</Pressable>;
}

export function Button({ title, onPress, variant = 'primary', busy, disabled, icon, style, small, accessibilityLabel, testID }: {
  title: string; testID?: string; onPress?: () => void; variant?: 'primary' | 'quiet' | 'danger' | 'ghost' | 'light' | 'outlineLight'; busy?: boolean; disabled?: boolean; icon?: ReactNode; style?: StyleProp<ViewStyle>; small?: boolean; accessibilityLabel?: string;
}) {
  const { colors } = useSession();
  const off = disabled || busy;
  // light / outlineLight sit on the forest-green bill strip.
  const bg = variant === 'primary' ? colors.forest : variant === 'danger' ? colors.error : variant === 'quiet' ? colors.paper3 : variant === 'light' ? '#ffffff' : 'transparent';
  const fg = variant === 'primary' || variant === 'danger' || variant === 'outlineLight' ? colors.onForest : variant === 'ghost' ? colors.link : variant === 'light' ? '#1f5f41' : colors.ink;
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? title} accessibilityState={{ disabled: !!off, busy: !!busy }} disabled={off}
    onPress={() => { if (variant === 'primary' || variant === 'light') Haptics.selectionAsync().catch(() => undefined); onPress?.(); }}
    android_ripple={{ color: variant === 'primary' || variant === 'danger' ? 'rgba(255,255,255,0.22)' : colors.rule2 }}
    style={({ pressed }) => [{ minHeight: small ? 40 : 50, paddingHorizontal: small ? space.md : space.lg, borderRadius: small ? radius.md : 12, overflow: 'hidden', backgroundColor: pressed && variant === 'primary' ? colors.forestPressed : pressed && variant === 'quiet' ? colors.rule2 : bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, opacity: off && !busy ? 0.45 : pressed ? 0.9 : 1 },
      variant === 'outlineLight' && { borderWidth: 1.5, borderColor: colors.onForestMuted }, style]}>
    {busy ? <ActivityIndicator color={fg}/> : icon}
    <Txt weight="semibold" size={small ? 'small' : 'body'} color={fg}>{title}</Txt>
  </Pressable>;
}

export function IconButton({ children, onPress, label, badge, onForest }: { children: ReactNode; onPress: () => void; label: string; badge?: number; onForest?: boolean }) {
  const { colors } = useSession();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} onPress={onPress} android_ripple={{ color: onForest ? 'rgba(255,255,255,0.2)' : colors.rule2, borderless: true, radius: 22 }}
    style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', opacity: pressed && Platform.OS !== 'android' ? 0.4 : 1 })}>
    {children}
    {!!badge && <View style={{ position: 'absolute', top: 6, right: 6, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.error, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}><Txt size="tiny" weight="bold" numeric color="#fff">{badge > 99 ? '99+' : badge}</Txt></View>}
  </Pressable>;
}

export type InputRef = ComponentRef<typeof TextInput>;
type FieldProps = TextInputProps & { label: string; hint?: string; error?: string; right?: ReactNode; prefix?: string; ref?: Ref<InputRef> };
export function Field({ label, hint, error, right, prefix, style, ref, ...input }: FieldProps) {
  const { colors, language } = useSession();
  const [focused, setFocused] = useState(false);
  return <View style={{ gap: space.xs }}>
    <Txt size="small" weight="medium" color={colors.ink2}>{label}</Txt>
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52, borderRadius: radius.md, borderCurve: 'continuous', borderWidth: focused ? 2 : 1, borderColor: error ? colors.error : focused ? colors.forest : colors.rule2, backgroundColor: input.editable === false ? colors.paper3 : colors.card, paddingHorizontal: focused ? space.md - 1 : space.md }}>
      {prefix ? <Txt color={colors.muted} style={{ marginRight: space.xs }}>{prefix}</Txt> : null}
      <TextInput ref={ref} accessibilityLabel={label} placeholderTextColor={colors.muted} maxFontSizeMultiplier={1.6} {...input}
        onFocus={e => { setFocused(true); input.onFocus?.(e); }} onBlur={e => { setFocused(false); input.onBlur?.(e); }}
        style={[{ flex: 1, minHeight: 46, fontFamily: fonts[language].regular, fontSize: 17, color: colors.ink, paddingVertical: input.multiline ? space.md : 0, textAlignVertical: input.multiline ? 'top' : 'center' }, style]}/>
      {right}
    </View>
    {error ? <Txt size="small" color={colors.error} accessibilityRole="text">{error}</Txt> : hint ? <Txt size="small" color={colors.muted}>{hint}</Txt> : null}
  </View>;
}

export function PasswordField(props: Omit<FieldProps, 'secureTextEntry'>) {
  const { colors, t } = useSession();
  const [shown, setShown] = useState(false);
  return <Field {...props} secureTextEntry={!shown} autoCapitalize="none" autoCorrect={false}
    right={<Pressable accessibilityRole="button" accessibilityLabel={shown ? t('Hide password', 'पासवर्ड लुकाउनुहोस्') : t('Show password', 'पासवर्ड देखाउनुहोस्')} onPress={() => setShown(!shown)} hitSlop={8} style={{ paddingHorizontal: space.sm, paddingVertical: space.sm }}>
      <Txt size="small" weight="semibold" color={colors.link}>{shown ? t('Hide', 'लुकाउनुहोस्') : t('Show', 'देखाउनुहोस्')}</Txt></Pressable>}/>;
}

/* A bottom sheet. Used for pickers, filters and confirmations. */
export function Sheet({ visible, onClose, title, children, full }: { visible: boolean; onClose: () => void; title: string; children: ReactNode; full?: boolean }) {
  const { colors, t } = useSession();
  const insets = useSafeAreaInsets();
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.backdrop }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Close', 'बन्द गर्नुहोस्')} style={{ flex: 1 }} onPress={onClose}/>
      <View style={{ backgroundColor: colors.paper2, borderTopLeftRadius: 22, borderTopRightRadius: 22, maxHeight: full ? '92%' : '85%', minHeight: full ? '70%' : undefined, paddingBottom: insets.bottom + space.md }}>
        <View style={{ alignItems: 'center', paddingTop: space.sm }}><View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: colors.rule2 }}/></View>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: space.sm }}>
          <Txt size="heading" weight="bold" style={{ flex: 1 }} accessibilityRole="header">{title}</Txt>
          <IconButton label={t('Close', 'बन्द गर्नुहोस्')} onPress={onClose}><X size={22} color={colors.ink}/></IconButton>
        </View>
        {children}
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

export type Option = { value: string; label: string; detail?: string };

/* A select field that opens a searchable bottom sheet. */
export function Select({ label, value, options, onChange, placeholder, hint, error, disabled, searchable, footer }: {
  label: string; value: string; options: Option[]; onChange: (value: string) => void; placeholder?: string; hint?: string; error?: string; disabled?: boolean; searchable?: boolean; footer?: ReactNode;
}) {
  const { colors, t } = useSession();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const chosen = options.find(o => o.value === value);
  const shown = useMemo(() => q ? options.filter(o => `${o.label} ${o.detail ?? ''}`.toLowerCase().includes(q.toLowerCase())) : options, [q, options]);
  return <View style={{ gap: space.xs }}>
    <Txt size="small" weight="medium" color={colors.ink2}>{label}</Txt>
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${chosen?.label ?? placeholder ?? ''}`} accessibilityState={{ disabled }} disabled={disabled} onPress={() => { setQ(''); setOpen(true); }}
      style={{ minHeight: 52, borderRadius: radius.md, borderCurve: 'continuous', borderWidth: 1, borderColor: error ? colors.error : colors.rule2, backgroundColor: disabled ? colors.paper3 : colors.card, paddingHorizontal: space.md, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <View style={{ flex: 1 }}>
        <Txt color={chosen ? colors.ink : colors.muted} numberOfLines={1}>{chosen?.label ?? placeholder ?? t('Choose', 'छान्नुहोस्')}</Txt>
        {chosen?.detail ? <Txt size="tiny" color={colors.muted} numberOfLines={1}>{chosen.detail}</Txt> : null}
      </View>
      {!disabled && <ChevronDown size={18} color={colors.muted}/>}
    </Pressable>
    {error ? <Txt size="small" color={colors.error}>{error}</Txt> : hint ? <Txt size="small" color={colors.muted}>{hint}</Txt> : null}
    <Sheet visible={open} onClose={() => setOpen(false)} title={label} full={searchable}>
      {searchable && <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}><SearchBox value={q} onChange={setQ} placeholder={t('Search', 'खोज्नुहोस्')} autoFocus/></View>}
      <FlatList data={shown} keyExtractor={o => o.value || '_none'} keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<View style={{ padding: space.xl }}><Txt color={colors.muted} center>{t('Nothing matches.', 'केही मिलेन।')}</Txt></View>}
        ListFooterComponent={footer ? <View style={{ padding: space.lg }}>{footer}</View> : undefined}
        renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityState={{ selected: item.value === value }} onPress={() => { onChange(item.value); setOpen(false); }}
          style={({ pressed }) => ({ paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: pressed ? colors.paper3 : 'transparent' })}>
          <View style={{ flex: 1 }}><Txt weight={item.value === value ? 'semibold' : 'regular'}>{item.label}</Txt>{item.detail ? <Txt size="small" color={colors.muted}>{item.detail}</Txt> : null}</View>
          {item.value === value && <Check size={20} color={colors.link}/>}
        </Pressable>}/>
    </Sheet>
  </View>;
}

export function SearchBox({ value, onChange, placeholder, autoFocus }: { value: string; onChange: (v: string) => void; placeholder: string; autoFocus?: boolean }) {
  const { colors, language, t } = useSession();
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48, borderRadius: radius.md, borderCurve: 'continuous', backgroundColor: colors.paper3, paddingHorizontal: space.md }}>
    <Search size={18} color={colors.muted}/>
    <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.muted} maxFontSizeMultiplier={1.6} autoFocus={autoFocus} autoCorrect={false} returnKeyType="search" accessibilityLabel={placeholder}
      style={{ flex: 1, fontFamily: fonts[language].regular, fontSize: 17, color: colors.ink, minHeight: 44, outlineWidth: 0 }}/>
    {!!value && <Pressable accessibilityRole="button" accessibilityLabel={t('Clear search', 'खोज हटाउनुहोस्')} hitSlop={8} onPress={() => onChange('')}><X size={18} color={colors.muted}/></Pressable>}
  </View>;
}

/* Two to four choices side by side, e.g. Cash / QR / Not paid yet. */
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label?: string }) {
  const { colors } = useSession();
  return <View style={{ gap: space.xs }}>
    {label ? <Txt size="small" weight="medium" color={colors.ink2}>{label}</Txt> : null}
    <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', backgroundColor: colors.paper3, borderRadius: radius.md, borderCurve: 'continuous', padding: 3, gap: 3 }}>
      {options.map(o => <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ checked: o.value === value }} onPress={() => { Haptics.selectionAsync().catch(() => undefined); onChange(o.value); }}
        style={{ flex: 1, minHeight: 44, borderRadius: radius.sm + 2, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xs, backgroundColor: o.value === value ? colors.card : 'transparent', borderWidth: o.value === value ? StyleSheet.hairlineWidth : 0, borderColor: colors.rule2 }}>
        <Txt size="small" weight={o.value === value ? 'bold' : 'medium'} color={o.value === value ? colors.ink : colors.muted} center numberOfLines={2}>{o.label}</Txt>
      </Pressable>)}
    </View>
  </View>;
}

export function SwitchRow({ label, value, onChange, hint, disabled }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string; disabled?: boolean }) {
  const { colors } = useSession();
  return <Pressable accessibilityRole="switch" accessibilityState={{ checked: value, disabled }} disabled={disabled} onPress={() => onChange(!value)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 }}>
    <View style={{ flex: 1 }}><Txt weight="medium">{label}</Txt>{hint ? <Txt size="small" color={colors.muted}>{hint}</Txt> : null}</View>
    <RNSwitch value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: colors.forest, false: colors.rule2 }} thumbColor="#ffffff" accessibilityLabel={label}/>
  </Pressable>;
}

/* One line in a list: title, detail, a figure on the right, and a chevron when it opens something. */
export function Row({ title, detail, right, rightDetail, onPress, icon, last, accessibilityLabel, tone, noteTone, detailLines = 1 }: {
  noteTone?: 'error' | 'success' | 'warning'; title: string; detail?: string; detailLines?: number; right?: string; rightDetail?: string; onPress?: () => void; icon?: ReactNode; last?: boolean; accessibilityLabel?: string; tone?: 'error' | 'success' | 'warning';
}) {
  const { colors } = useSession();
  const toneColor = tone === 'error' ? colors.error : tone === 'success' ? colors.success : tone === 'warning' ? colors.warning : colors.ink;
  const inner = <>
    {icon}
    <View style={{ flex: 1, gap: 1 }}>
      <Txt weight="semibold" numberOfLines={2}>{title}</Txt>
      {detail ? <Txt size="small" color={colors.muted} numberOfLines={detailLines}>{detail}</Txt> : null}
    </View>
    {(right || rightDetail) && <View style={{ alignItems: 'flex-end', gap: 1, maxWidth: '45%' }}>
      {right ? <Txt weight="bold" numeric color={toneColor} numberOfLines={1}>{right}</Txt> : null}
      {rightDetail ? <Txt size="tiny" weight={noteTone ? 'semibold' : 'regular'} color={noteTone === 'error' ? colors.error : noteTone === 'success' ? colors.success : noteTone === 'warning' ? colors.warning : tone ? toneColor : colors.muted} numberOfLines={1}>{rightDetail}</Txt> : null}
    </View>}
    {onPress && <ChevronRight size={16} color={colors.rule2} strokeWidth={2.5}/>}
  </>;
  const style: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, minHeight: 56, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: colors.rule };
  if (!onPress) return <View style={style} accessibilityLabel={accessibilityLabel}>{inner}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? [title, detail, right].filter(Boolean).join(', ')} onPress={onPress} android_ripple={{ color: colors.rule2 }} style={({ pressed }) => [style, pressed && Platform.OS !== 'android' && { backgroundColor: colors.paper3 }]}>{inner}</Pressable>;
}

export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const { colors } = useSession();
  return <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 36 }}>
    <Txt size="title" weight="bold" style={{ flex: 1 }} accessibilityRole="header">{title}</Txt>
    {action && onAction && <Pressable accessibilityRole="button" onPress={onAction} hitSlop={10} style={{ minHeight: 44, justifyContent: 'center' }}><Txt size="small" weight="semibold" color={colors.link}>{action}</Txt></Pressable>}
  </View>;
}

export function Status({ state }: { state: string }) {
  const { colors, t } = useSession();
  const map: Record<string, [string, string, string, string]> = {
    draft: [t('Draft', 'मस्यौदा'), colors.warning, colors.warningBg, ''],
    posted: [t('Posted', 'प्रविष्ट'), colors.success, colors.successBg, ''],
    paid: [t('Paid', 'भुक्तानी भयो'), colors.success, colors.successBg, ''],
    open: [t('Due', 'बाँकी'), colors.ink2, colors.paper3, ''],
    overdue: [t('Overdue', 'भाका नाघेको'), colors.error, colors.errorBg, ''],
    void: [t('Void', 'रद्द'), colors.muted, colors.paper3, ''],
  };
  const [label, fg, bg] = map[state] ?? [state, colors.ink2, colors.paper3];
  return <View style={{ alignSelf: 'flex-start', backgroundColor: bg, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}><Txt size="tiny" weight="bold" color={fg}>{label}</Txt></View>;
}

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'success' | 'warning' | 'error' }) {
  const { colors } = useSession();
  const [fg, bg] = tone === 'success' ? [colors.success, colors.successBg] : tone === 'warning' ? [colors.warning, colors.warningBg] : tone === 'error' ? [colors.error, colors.errorBg] : [colors.ink2, colors.mint];
  const Icon = tone === 'success' ? Check : tone === 'info' ? Info : AlertTriangle;
  return <View accessibilityRole={tone === 'error' ? 'alert' : undefined} style={{ flexDirection: 'row', gap: space.sm, backgroundColor: bg, borderRadius: radius.md, borderCurve: 'continuous', padding: space.md, alignItems: 'flex-start' }}>
    <Icon size={18} color={fg} style={{ marginTop: 2 }}/>
    {/* Text, or several text pieces (`{a}{cond ? b : ''}`), goes inside Txt: bare strings in a View crash on a phone. */}
    <View style={{ flex: 1 }}>{Children.toArray(children).every(c => typeof c === 'string' || typeof c === 'number')
      ? <Txt size="small" color={tone === 'info' ? colors.ink2 : fg}>{children}</Txt> : children}</View>
  </View>;
}

export function errorMessage(error: unknown, fallback = 'Something went wrong. Try again.') {
  if (!error) return '';
  if (error instanceof ApiError || error instanceof Error) return error.message;
  return fallback;
}

export function ErrorNotice({ error }: { error: unknown }) {
  if (!error) return null;
  return <Notice tone="error">{errorMessage(error)}</Notice>;
}

export function Empty({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  const { colors } = useSession();
  return <View style={{ alignItems: 'center', paddingVertical: space.xxl, paddingHorizontal: space.lg, gap: space.sm }}>
    <Txt size="heading" weight="bold" center>{title}</Txt>
    {description ? <Txt color={colors.muted} center>{description}</Txt> : null}
    {action ? <View style={{ marginTop: space.sm, alignSelf: 'stretch' }}>{action}</View> : null}
  </View>;
}

/* Loading, error and data states for one query, so no screen forgets any of them. */
export function QueryView<T>({ query, children, loading }: { query: UseQueryResult<T>; children: (data: T) => ReactNode; loading?: ReactNode }) {
  const { t } = useSession();
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) return <View style={{ gap: space.md }}><ErrorNotice error={query.error}/><Button variant="quiet" title={t('Try again', 'फेरि प्रयास गर्नुहोस्')} onPress={() => query.refetch()}/></View>;
  return <>{loading ?? <Skeleton/>}</>;
}

export function Skeleton({ rows = 4 }: { rows?: number }) {
  const { colors, t } = useSession();
  return <View accessibilityLabel={t('Loading', 'लोड हुँदैछ')} accessibilityRole="progressbar" style={{ gap: space.md }}>
    {Array.from({ length: rows }).map((_, i) => <View key={i} style={{ height: i === 0 ? 92 : 56, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: colors.paper3, opacity: 1 - i * 0.15 }}/>)}
  </View>;
}

/* Money with the right colour for owed / owing when asked. */
export function Money({ value, size = 'body', weight = 'bold', color, style }: { value: string | number | null | undefined; size?: Size; weight?: Weight; color?: string; style?: StyleProp<TextStyle> }) {
  return <Txt numeric size={size} weight={weight} color={color} style={style}>{npr(value)}</Txt>;
}

/* A calendar day shown in AD or BS, whichever the person chose. BS dates come from the server's calendar. */
export function DateText({ value, size = 'body', color, weight, withYear = true }: { value: string | null | undefined; size?: Size; color?: string; weight?: Weight; withYear?: boolean }) {
  const label = useDateLabel(value, withYear);
  return <Txt size={size} color={color} weight={weight}>{label}</Txt>;
}

export function useDateLabel(value: string | null | undefined, withYear = true) {
  const { calendar, language, me } = useSession();
  const day = value?.slice(0, 10);
  const bs = useQuery({ queryKey: ['bs', day], queryFn: () => api<{ bs: string }>(`/calendar?date=${day}`), enabled: calendar === 'bs' && !!day && !!me, staleTime: Infinity, gcTime: 24 * 3600_000 });
  if (!day) return '—';
  if (calendar === 'bs') return bs.data ? bsLabel(bs.data.bs, language, withYear) : adLabel(day, withYear);
  return adLabel(day, withYear);
}

export function Divider() {
  const { colors } = useSession();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.rule2 }}/>;
}

export function Chip({ label, selected, onPress, count }: { label: string; selected?: boolean; onPress: () => void; count?: number }) {
  const { colors } = useSession();
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress}
    style={{ minHeight: 38, paddingHorizontal: 14, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: selected ? colors.forest : colors.paper3 }}>
    <Txt size="small" weight="semibold" color={selected ? colors.onForest : colors.ink}>{label}</Txt>
    {count !== undefined && <Txt size="tiny" weight="bold" numeric color={selected ? colors.onForestMuted : colors.muted}>{count}</Txt>}
  </Pressable>;
}

export function ChipRow({ children }: { children: ReactNode }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingVertical: 2 }}>{children}</ScrollView>;
}

/* A "label: value" pair in a details block. */
export function Pair({ label, value, children }: { label: string; value?: string; children?: ReactNode }) {
  const { colors } = useSession();
  return <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md, paddingVertical: 6 }}>
    <Txt size="small" color={colors.muted}>{label}</Txt>
    {children ?? <Txt size="small" weight="semibold" style={{ flexShrink: 1, textAlign: 'right' }}>{value ?? '—'}</Txt>}
  </View>;
}

/* Remembers the last value of a fast-changing input, so lists don't filter on every keystroke. */
export function useDebounced<T>(value: T, ms = 200) {
  const [v, setV] = useState(value);
  useEffect(() => { const id = setTimeout(() => setV(value), ms); return () => clearTimeout(id); }, [value, ms]);
  return v;
}

/* A person's monogram in a tone picked from their name, so the same customer always looks the same. */
export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const { scheme } = useSession();
  const tones = avatarTones[scheme === 'dark' ? 'dark' : 'light'];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [bg, fg] = tones[h % tones.length];
  const letters = initials(name) || '?';
  return <View importantForAccessibility="no" style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
    <Txt size={size >= 40 ? 'small' : 'tiny'} weight="bold" color={fg}>{letters}</Txt>
  </View>;
}

/*
 * The rubber stamp a shopkeeper presses on a paid bill. Same family as the lime total on the BillStrip: it marks
 * what happened to the money. `drop` plays once when a bill has just been posted on this phone.
 */
export function Stamp({ state, drop }: { state: 'paid' | 'overdue' | 'draft' | 'open' | 'posted' | 'void' | string; drop?: boolean }) {
  const { colors, t } = useSession();
  const map: Record<string, [string, string]> = {
    paid: [t('PAID', 'भुक्तानी भयो'), colors.success], posted: [t('POSTED', 'प्रविष्ट'), colors.success],
    overdue: [t('OVERDUE', 'भाका नाघेको'), colors.error], draft: [t('DRAFT', 'मस्यौदा'), colors.muted],
    open: [t('DUE', 'बाँकी'), colors.warning], void: [t('VOID', 'रद्द'), colors.muted],
  };
  const [label, color] = map[state] ?? [state.toUpperCase(), colors.muted];
  const [anim] = useState(() => new Animated.Value(drop ? 0 : 1));
  useEffect(() => {
    if (!drop) return;
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then(reduce => {
      if (!live) return;
      if (reduce) { anim.setValue(1); return; }
      Animated.timing(anim, { toValue: 1, duration: 260, easing: Easing.bezier(0.23, 1, 0.32, 1), useNativeDriver: true }).start();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    }).catch(() => anim.setValue(1));
    return () => { live = false; };
  }, [drop, anim]);
  const scale = anim.interpolate({ inputRange: [0, 1], outputRange: [1.35, 1] });
  return <Animated.View accessible accessibilityLabel={label} style={{ opacity: anim, transform: [{ rotate: '-8deg' }, { scale }],
    alignSelf: 'flex-start', borderWidth: 2.5, borderColor: color, borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: 2 }}>
    <Txt size="small" weight="heavy" color={color} style={{ letterSpacing: 1.5 }}>{label}</Txt>
  </Animated.View>;
}

/* A figure that is also a filter: tap "Overdue Rs. 12,000" to see those bills. Only used in pairs. */
export function StatTile({ label, value, tone, selected, onPress, onForest }: { label: string; value: string; tone?: 'error' | 'warning' | 'success'; selected?: boolean; onPress?: () => void; onForest?: boolean }) {
  const { colors } = useSession();
  const toneColor = tone === 'error' ? colors.error : tone === 'warning' ? colors.warning : tone === 'success' ? colors.success : colors.ink;
  const bg = onForest ? 'rgba(255,255,255,0.10)' : selected ? colors.mint : colors.card;
  const inner = <>
    <Txt size="small" weight="medium" color={onForest ? colors.onForestMuted : colors.muted} numberOfLines={1}>{label}</Txt>
    <Txt size="heading" weight="heavy" numeric color={onForest ? colors.onForest : toneColor} numberOfLines={1}>{value}</Txt>
  </>;
  const style: ViewStyle = { flex: 1, minHeight: 64, borderRadius: radius.md, borderCurve: 'continuous', paddingHorizontal: space.md, paddingVertical: space.sm, gap: 2, backgroundColor: bg,
    borderWidth: selected && !onForest ? 1.5 : 0, borderColor: colors.forest, justifyContent: 'center' };
  if (!onPress) return <View style={style}>{inner}</View>;
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: !!selected }} accessibilityLabel={`${label}, ${value}`} onPress={onPress}
    style={({ pressed }) => [style, pressed && { opacity: 0.75 }]}>{inner}</Pressable>;
}
