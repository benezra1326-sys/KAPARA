import { useState } from 'react';
import * as Location from 'expo-location';
import { ActivityIndicator, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { REGIONS, type Region } from '@kapara/config';
import { fonts, hitSlop, radius, space } from '@kapara/design';
import { browseStore, recentCities, useBrowseRegion, useRecentCities } from '../me/browse';
import { flagOf, groupByCountry, nearestCity, searchCities } from '../me/cities';
import { cityOf } from '../me/identity';
import { meStore } from '../me/store';
import { canBrowseOtherCity } from '../premium/plans';
import { openPaywall, usePlan } from '../premium/store';
import { useTheme } from '../theme';
import { showDialog } from './Dialog';
import { Icon } from './Icon';
import { Sheet } from './Sheet';
import { fontFor, Text } from './Text';

/** Country name in the app's language, when the platform knows it. */
function countryName(code: string, lang: string) {
  try { return new Intl.DisplayNames([lang], { type: 'region' }).of(code) ?? code; } catch { return code; }
}

type NearState = 'idle' | 'busy' | 'denied' | 'failed';

/**
 * Choosing a city, redone on 04/12 after Hinge's "My neighborhood" and
 * Tinder's Passport (Avishay: "le code de la ville doit être mieux fait"):
 * a search field, "Near me" in one tap, the last cities picked, and every
 * city grouped by country with its flag. Two different questions, never mixed:
 * - mode "home": where do I live? Part of the profile. Free to change, any
 *   time, for everyone (Avishay, 04/12; the database no longer refuses it).
 * - mode "browse": which city does "Pour toi" show? One's own city is free;
 *   looking at another city without moving is Plus and Cercle (Avishay,
 *   23/11). On the free plan, picking another city asks: make it my city
 *   (free) or look at it with Plus.
 * No city is hard-coded: the list comes from REGIONS. The position used by
 * "Near me" stays on the phone: only the nearest city is kept.
 */
export function CitySheet({ visible, onClose, mode = 'browse' }: { visible: boolean; onClose: () => void; mode?: 'home' | 'browse' }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const { code: current, home } = useBrowseRegion();
  const recent = useRecentCities();
  const plan = usePlan();
  const paid = plan.data ? canBrowseOtherCity(plan.data.plan, plan.data.isAdmin) : false;
  // One's own city is free to change, any time (Avishay, 04/12). Only looking at another city is paid.
  const allowed = paid || mode === 'home';
  const selected = mode === 'home' ? home : current;
  const [query, setQuery] = useState('');
  const [near, setNear] = useState<NearState>('idle');
  const lang = i18n.language;
  const label = (r: Region) => ({ city: cityOf(r.code), country: countryName(r.country, lang) });
  const homeRegion = REGIONS.find((r) => r.code === home);
  const close = () => { setQuery(''); setNear('idle'); onClose(); };
  const locked = (code: string) => !allowed && code !== home;

  const pick = (code: string) => {
    if (locked(code)) {
      // Free plan in "Pour toi": make this city one's own (free), or look at it without moving (Plus).
      const city = cityOf(code);
      showDialog(city, t('browse.choiceBody', { city, home: cityOf(home) }), [
        { text: t('browse.makeHome', { city }), onPress: () => { recentCities.add(code); meStore.set({ regionCode: code }); browseStore.set(null); close(); } },
        { text: t('browse.lookWithPlus'), onPress: () => { close(); openPaywall('otherCity'); } },
        { text: t('ui.cancel'), style: 'cancel' },
      ]);
      return;
    }
    if (code !== home) recentCities.add(code);
    if (mode === 'home') {
      if (code !== home) { meStore.set({ regionCode: code }); browseStore.set(null); }
    } else {
      browseStore.set(code === home ? null : code);
    }
    close();
  };

  const nearMe = async () => {
    setNear('busy');
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) { setNear('denied'); return; }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low });
      setNear('idle');
      pick(nearestCity({ lat: pos.coords.latitude, lng: pos.coords.longitude }).region.code);
    } catch {
      setNear('failed');
    }
  };

  const searching = query.trim().length > 0;
  const found = searching ? searchCities(query, label) : [];
  const recentRegions = recent.map((code) => REGIONS.find((r) => r.code === code)).filter((r): r is Region => !!r && r.code !== selected).slice(0, 4);
  const listed = REGIONS.filter((r) => mode === 'home' || r.code !== home);
  const groups = groupByCountry(listed, label, homeRegion?.country, lang);

  const row = (r: Region, i: number, hint?: string) => {
    const on = r.code === selected;
    const { city, country } = label(r);
    return (
      <Pressable key={r.code} onPress={() => pick(r.code)} accessibilityRole="radio" accessibilityState={{ checked: on }}
        accessibilityLabel={`${city}, ${country}`}
        style={({ pressed }) => ({ minHeight: hitSlop + 4, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.xs,
          borderTopWidth: i ? 1 : 0, borderTopColor: c.border, opacity: pressed ? 0.6 : 1 })}>
        <View style={{ flex: 1 }}>
          <Text variant={on ? 'bodyStrong' : 'body'} style={on ? { color: c.accent } : undefined}>{city}</Text>
          {hint ? <Text variant="caption" tone="textSubtle">{hint}</Text> : null}
        </View>
        {on ? <Icon name="check" size={20} color={c.accent} /> : null}
      </Pressable>
    );
  };

  const overline = (text: string, first?: boolean) => (
    <Text variant="overline" tone="textSubtle" style={{ marginTop: first ? 0 : space.lg, marginBottom: space.xs }}>{text}</Text>
  );

  return (
    <Sheet visible={visible} onClose={close}>
      <View style={{ gap: space.xs }}>
        <Text variant="heading" accessibilityRole="header">{t(mode === 'home' ? 'browse.homeTitle' : 'browse.title')}</Text>
        <Text variant="caption" tone="textMuted">{t(mode === 'home' ? 'browse.homeBody' : 'browse.body')}</Text>
      </View>

      {/* Search, as on Hinge: type a city or a country. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48, borderRadius: radius.pill, borderWidth: 1,
        borderColor: c.border, backgroundColor: c.surface, paddingHorizontal: space.lg }}>
        <Icon name="pin" size={18} color={c.textMuted} />
        <TextInput value={query} onChangeText={setQuery} placeholder={t('browse.search')} placeholderTextColor={c.textSubtle}
          accessibilityLabel={t('browse.search')} autoCorrect={false} autoCapitalize="words" returnKeyType="search" selectionColor={c.accent}
          onSubmitEditing={() => { if (found[0]) pick(found[0].code); }}
          style={{ flex: 1, minHeight: 46, color: c.text, fontFamily: fontFor(fonts.body), fontSize: 16,
            ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}) }} />
        {searching ? (
          <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel={t('browse.clear')} hitSlop={12}>
            <Icon name="close" size={18} color={c.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView style={{ maxHeight: 440 }} accessibilityRole="radiogroup" keyboardShouldPersistTaps="handled">
        {searching ? (
          found.length ? found.map((r, i) => row(r, i, `${flagOf(r.country)} ${label(r).country}`)) : (
            <View style={{ paddingVertical: space.lg, gap: space.xs }}>
              <Text variant="bodyStrong">{t('browse.noResult', { query: query.trim() })}</Text>
              <Text variant="caption" tone="textMuted">{t('browse.noResultBody')}</Text>
            </View>
          )
        ) : (
          <>
            {/* Near me, in one tap (Tinder Passport, Hinge's compass). */}
            <Pressable onPress={nearMe} disabled={near === 'busy'} accessibilityRole="button" accessibilityLabel={t('browse.nearMe')}
              style={({ pressed }) => ({ minHeight: hitSlop + 4, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.xs, opacity: pressed ? 0.6 : 1 })}>
              <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accentSoft }}>
                {near === 'busy' ? <ActivityIndicator size="small" color={c.accent} /> : <Icon name="pin" size={16} color={c.accent} />}
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong" tone="accent">{t('browse.nearMe')}</Text>
                <Text variant="caption" tone={near === 'denied' || near === 'failed' ? 'danger' : 'textSubtle'}>
                  {t(near === 'denied' ? 'browse.nearMeDenied' : near === 'failed' ? 'browse.nearMeFailed' : 'browse.nearMeHint')}
                </Text>
              </View>
            </Pressable>

            {mode === 'browse' && homeRegion ? (
              <View>
                {overline(t('browse.mine'))}
                {row(homeRegion, 0, t('browse.mineHint'))}
              </View>
            ) : null}

            {recentRegions.length ? (
              <View>
                {overline(t('browse.recent'))}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                  {recentRegions.map((r) => (
                    <Pressable key={r.code} onPress={() => pick(r.code)} accessibilityRole="button"
                      accessibilityLabel={label(r).city}
                      style={({ pressed }) => ({ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md,
                        borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, opacity: pressed ? 0.6 : 1 })}>
                      <Text variant="body">{flagOf(r.country)}</Text>
                      <Text variant="body">{label(r).city}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            {groups.map((g) => (
              <View key={g.country}>
                {overline(`${flagOf(g.country)}  ${g.name}`)}
                {g.cities.map((r, i) => row(r, i))}
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </Sheet>
  );
}

/** "PARIS ⌄": which city "Pour toi" shows; opens the browse sheet. */
export function CityButton({ onPhoto }: { onPhoto?: boolean } = {}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { code, elsewhere } = useBrowseRegion();
  const city = cityOf(code);
  // Over a photo (« Pour toi »): cream on a light veil.
  const ink = onPhoto ? '#FFF6EC' : elsewhere ? c.accent : c.text;
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={t('city.change', { city })} hitSlop={6}
        style={({ pressed }) => ({ minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md,
          borderRadius: radius.pill, borderWidth: 1,
          borderColor: onPhoto ? 'rgba(255,246,236,0.42)' : elsewhere ? c.accent : c.border,
          backgroundColor: onPhoto ? 'rgba(42,20,24,0.28)' : elsewhere ? c.accentSoft : 'transparent', opacity: pressed ? 0.6 : 1 })}>
        <Icon name="pin" size={14} color={ink} />
        <Text variant="overline" style={{ color: ink }}>{city}</Text>
        <View style={{ transform: [{ rotate: '90deg' }] }}><Icon name="chevron" size={12} color={onPhoto ? ink : c.textMuted} /></View>
      </Pressable>
      <CitySheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}
