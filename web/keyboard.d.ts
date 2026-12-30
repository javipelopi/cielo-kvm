// A virtual key always encodes physical USB position, translated legend and
// relative width. A typed character can require several sequential chords.
type KeyCap = [code: string, label: string, width: number];
type CharacterPlan = string[][];
type KeyMapping = Readonly<Record<string,string>>;
type KeyboardTransport = Pick<CieloHidSession,"key"|"releaseAll"|"onReset">;
type SessionKeys = InstanceType<typeof Keys>;

interface KeyLayers {
  plain: string;
  shift: string;
  alt?: string | KeyMapping;
  altShift?: string | KeyMapping;
  dead?: string;
  altDead?: string;
  deadPositions?: readonly number[];
  iso?: boolean;
}
interface KeyProfile extends KeyLayers {
  mac?: Partial<KeyLayers>;
}
interface ExtraKeyboardLayout extends KeyLayers {
  name: string;
  lang: string;
  alt: string;
  altShift: string;
  dead: string;
  deadPositions: readonly number[];
  iso: boolean;
}
interface AndroidOverlay {
  plain?: KeyMapping;
  shift?: KeyMapping;
  alt?: KeyMapping;
  altShift?: KeyMapping;
  dead?: readonly (string | null)[];
}
interface Window {
  Keys: typeof Keys;
  AndroidTarget: typeof AndroidTarget;
  CieloExtraLayouts: Readonly<Record<string, ExtraKeyboardLayout>>;
}
