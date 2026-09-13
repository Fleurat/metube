import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons';
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, radius } from '@/lib/theme';

export type SheetAction = {
  key: string;
  label: string;
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
  /** Use MaterialCommunityIcons instead of MaterialIcons */
  community?: boolean;
  active?: boolean;
  detail?: string;
  onPress: () => void;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  title?: string;
  actions?: SheetAction[];
  children?: React.ReactNode;
};

/** Lightweight YouTube-style options sheet (no extra native deps). */
export function BottomSheet({ visible, onClose, title, actions, children }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={styles.handle} />
        {title ? <Text style={styles.title}>{title}</Text> : null}
        {actions?.map((a) => (
          <Pressable
            key={a.key}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            onPress={() => {
              a.onPress();
              onClose();
            }}>
            {a.community ? (
              <MaterialCommunityIcons name={a.icon as never} size={24} color={a.active ? colors.like : colors.text} />
            ) : (
              <MaterialIcons name={a.icon} size={24} color={a.active ? colors.like : colors.text} />
            )}
            <Text style={[styles.label, a.active && { color: colors.like }]}>{a.label}</Text>
            {a.detail ? <Text style={styles.detail}>{a.detail}</Text> : null}
          </Pressable>
        ))}
        {children}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingTop: 8,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.textTertiary,
    marginBottom: 8,
  },
  title: { color: colors.text, fontSize: 16, fontWeight: '600', paddingHorizontal: 20, paddingVertical: 10 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14, gap: 20 },
  rowPressed: { backgroundColor: colors.surfaceHigh },
  label: { color: colors.text, fontSize: 15, flex: 1 },
  detail: { color: colors.textSecondary, fontSize: 14 },
});
