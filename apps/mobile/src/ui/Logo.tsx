import { View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { APP } from '@kapara/config';
import { palette } from '@kapara/design';
import { useTheme } from '../theme';
import { WORD } from './logoPaths';

/**
 * The light on the i: "ziv" means radiance. A solid core and a soft halo.
 * Drawn apart from the letters (the word uses a dotless i).
 */
function Light({ id, core, edge }: { id: string; core: string; edge: string }) {
  const { cx, cy, r } = WORD.light;
  return (
    <>
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={core} />
          <Stop offset="0.5" stopColor={edge} stopOpacity={0.55} />
          <Stop offset="1" stopColor={edge} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={cx} cy={cy} r={r * 1.8} fill={`url(#${id})`} />
      <Circle cx={cx} cy={cy} r={r} fill={core} />
    </>
  );
}

/** App-icon mark: "ziv" in cream on a tile that warms from candle amber to garnet. */
export function BrandMark({ size = 56 }: { size?: number }) {
  const pad = WORD.width * 0.2;
  const box = WORD.width + pad * 2;
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: size * 0.26, overflow: 'hidden' }}>
      <Svg width={size} height={size} viewBox={`0 0 ${box} ${box}`}>
        <Defs>
          <LinearGradient id="zivTile" x1="0" y1="0" x2="0.35" y2="1">
            <Stop offset="0" stopColor="#F7B46C" />
            <Stop offset="0.5" stopColor="#C2475C" />
            <Stop offset="1" stopColor="#7A1734" />
          </LinearGradient>
        </Defs>
        <Rect width={box} height={box} fill="url(#zivTile)" />
        <G transform={`translate(${pad} ${(box - WORD.height) / 2})`}>
          <Path d={WORD.d} fill={palette.cream} transform={`translate(0 ${WORD.top})`} />
          <Light id="zivTileLight" core="#FFFFFF" edge="#FFD49A" />
        </G>
      </Svg>
    </View>
  );
}

/** ZIV wordmark: "ziv" in lowercase Gabarito ExtraBold, the i's dot a warm light. */
export function Wordmark({ size = 20, header = false, ground }: { size?: number; header?: boolean; ground?: 'light' | 'dark' }) {
  const { c, dark: themeDark } = useTheme();
  // `ground` forces the colours when the logo sits on a fixed ground (welcome halo, the night paywall).
  const dark = ground ? ground === 'dark' : themeDark;
  const h = size * 1.9;
  const w = (WORD.width / WORD.height) * h;
  return (
    <View accessible accessibilityRole={header ? 'header' : 'text'} accessibilityLabel={APP.name}>
      <Svg width={w} height={h} viewBox={`0 0 ${WORD.width} ${WORD.height}`}>
        <Path d={WORD.d} fill={dark ? (ground ? palette.cream : c.text) : palette.grenat} transform={`translate(0 ${WORD.top})`} />
        <Light id={dark ? 'zivWordDark' : 'zivWord'} core={dark ? '#FFE2B8' : palette.amber} edge={palette.amber} />
      </Svg>
    </View>
  );
}

/** Mark + wordmark, side by side. */
export function Logo({ size = 40, header = false }: { size?: number; header?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.3 }}>
      <BrandMark size={size} />
      <Wordmark size={size * 0.42} header={header} />
    </View>
  );
}
