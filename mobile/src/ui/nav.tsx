import { useSession } from '../lib/session';
import { fonts, weights } from './theme';

/*
 * One set of options for every native stack: the platform's own navigation bar (UINavigationBar on iPhone,
 * the Material top app bar on Android) with its back button, swipe-back and push animation. The bar matches
 * the page colour and has no rule under it, so a large title reads as part of the page the way Settings does.
 */
export function useStackOptions() {
  const { colors, language } = useSession();
  const family = fonts[language].semibold;
  const weight = language === 'en' ? weights.semibold : undefined;
  return {
    headerShown: true,
    headerStyle: { backgroundColor: colors.paper },
    headerShadowVisible: false,
    headerLargeTitleShadowVisible: false,
    headerTintColor: colors.link,
    headerTitleStyle: { color: colors.ink, fontFamily: family, fontWeight: weight },
    headerLargeTitleStyle: { color: colors.ink, fontFamily: fonts[language].bold, fontWeight: language === 'en' ? weights.bold : undefined },
    headerBackTitleStyle: { fontFamily: fonts[language].regular },
    contentStyle: { backgroundColor: colors.paper },
  } as const;
}
