import { useTranslation } from 'react-i18next';

const copy = {
  en: {
    unconfirmed: 'We couldn’t confirm your booking',
    required: 'Fields marked * are required.',
    summary: 'Your visit',
    service: 'Service',
    office: 'Location',
    when: 'Date and time',
    zone: 'Your time zone',
    optional: 'Optional',
    next: 'When your appointment is booked, save the code shown on the next screen for check-in.',
    unavailable: 'No services are available to book right now. Please try again later.',
    copy: 'Copy code',
    copied: 'Code copied',
    manual: 'Select the code above to copy it, or write it down.',
  },
  es: {
    unconfirmed: 'No pudimos confirmar tu cita',
    required: 'Los campos marcados con * son obligatorios.',
    summary: 'Tu visita',
    service: 'Servicio',
    office: 'Ubicación',
    when: 'Fecha y hora',
    zone: 'Tu zona horaria',
    optional: 'Opcional',
    next: 'Al reservar tu cita, guarda el código de la siguiente pantalla para registrar tu llegada.',
    unavailable: 'No hay servicios disponibles para reservar en este momento. Vuelve a intentarlo más tarde.',
    copy: 'Copiar código',
    copied: 'Código copiado',
    manual: 'Selecciona el código de arriba para copiarlo o anótalo.',
  },
  ht: {
    unconfirmed: 'Nou pa t kapab konfime randevou ou',
    required: 'Ou dwe ranpli tout chan ki gen yon *.',
    summary: 'Vizit ou',
    service: 'Sèvis',
    office: 'Kote',
    when: 'Dat ak lè',
    zone: 'Zòn lè ou',
    optional: 'Si ou vle',
    next: 'Lè ou fin pran randevou a, konsève kòd ki sou pwochen ekran an pou w ka anrejistre lè ou rive.',
    unavailable: 'Pa gen sèvis ki disponib pou pran randevou kounye a. Tanpri eseye ankò pita.',
    copy: 'Kopye kòd la',
    copied: 'Kòd la kopye',
    manual: 'Chwazi kòd ki anlè a pou w kopye l, oswa ekri l.',
  },
  pt: {
    unconfirmed: 'Não conseguimos confirmar seu agendamento',
    required: 'Os campos marcados com * são obrigatórios.',
    summary: 'Sua visita',
    service: 'Serviço',
    office: 'Local',
    when: 'Data e hora',
    zone: 'Seu fuso horário',
    optional: 'Opcional',
    next: 'Após agendar, guarde o código exibido na próxima tela para fazer o check-in.',
    unavailable: 'Não há serviços disponíveis para agendamento no momento. Tente novamente mais tarde.',
    copy: 'Copiar código',
    copied: 'Código copiado',
    manual: 'Selecione o código acima para copiá-lo ou anote-o.',
  },
};

export function useBookingCopy() {
  const { i18n } = useTranslation();
  const language = i18n.language?.toLowerCase().split('-')[0];
  return language === 'es' || language === 'ht' || language === 'pt' ? copy[language] : copy.en;
}
