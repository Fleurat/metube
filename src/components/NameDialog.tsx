import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { absoluteFill, colors, radius } from '@/lib/theme';

type Props = {
  visible: boolean;
  title: string;
  initial: string;
  onCancel: () => void;
  onSubmit: (name: string) => void;
};

/** Small centred text-input dialog (RN's Alert.prompt is iOS-only). Change `key` to reset the field. */
export function NameDialog({ visible, title, initial, onCancel, onSubmit }: Props) {
  const [name, setName] = useState(initial);
  const submit = () => {
    if (name.trim()) onSubmit(name.trim());
  };
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={styles.backdrop} onPress={onCancel} />
      <View style={styles.wrap} pointerEvents="box-none">
        <View style={styles.dialog}>
          <Text style={styles.title}>{title}</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Playlist name"
            placeholderTextColor={colors.textTertiary}
            style={styles.input}
            autoFocus
            maxLength={60}
            returnKeyType="done"
            onSubmitEditing={submit}
          />
          <View style={styles.buttons}>
            <Pressable onPress={onCancel} style={styles.button}>
              <Text style={styles.buttonText}>Cancel</Text>
            </Pressable>
            <Pressable onPress={submit} disabled={!name.trim()} style={[styles.button, !name.trim() && styles.disabled]}>
              <Text style={[styles.buttonText, { color: colors.like }]}>{initial ? 'Save' : 'Create'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...absoluteFill, backgroundColor: 'rgba(0,0,0,0.55)' },
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  dialog: { width: '100%', maxWidth: 380, backgroundColor: colors.surface, borderRadius: radius.lg, padding: 20, gap: 14 },
  title: { color: colors.text, fontSize: 17, fontWeight: '600' },
  input: { color: colors.text, fontSize: 16, backgroundColor: colors.surfaceHigh, borderRadius: radius.md, paddingHorizontal: 12, height: 44 },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  button: { paddingHorizontal: 14, paddingVertical: 8 },
  disabled: { opacity: 0.4 },
  buttonText: { color: colors.text, fontSize: 15, fontWeight: '600' },
});
