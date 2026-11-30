function configured(value: string | undefined) {
  const trimmed = value?.trim();
  return trimmed && !trimmed.startsWith("REPLACE_WITH_") ? trimmed : "";
}

export const operatorName = configured(import.meta.env.VITE_OPERATOR_NAME);
export const privacyEmail = configured(import.meta.env.VITE_PRIVACY_CONTACT_EMAIL);
export const supportEmail = configured(import.meta.env.VITE_SUPPORT_EMAIL);
