import { useTranslation } from 'react-i18next';

const copy = {
  en: {
    search: 'Name, ticket or service', clear: 'Clear filters', all: 'All statuses',
    count: (shown: number, total: number) => `Showing ${shown} of ${total}`,
    filtered: 'Clear filters to call the next customer in queue order.',
    active: 'Current Queue', waiting: 'Waiting', serving: 'Now Serving', served: 'Completed',
    no_show: 'No-Show', since: 'Since arrival', ticket: 'Ticket', position: 'Queue position',
    wait: 'Estimated wait', call: 'Call Next Customer', finish: 'Mark Served',
    today: 'Served today', noShows: 'No-shows today',
    recent: 'Arrived in the last 24 h', localDay: 'Local day', controls: 'Queue Controls',
    empty: 'Queue is empty', emptyActivity: 'No queue activity',
  },
  es: {
    search: 'Nombre, turno o servicio', clear: 'Quitar filtros', all: 'Todos los estados',
    count: (shown: number, total: number) => `Se muestran ${shown} de ${total}`,
    filtered: 'Quita los filtros para llamar al siguiente cliente en orden de llegada.',
    active: 'Cola actual', waiting: 'En espera', serving: 'En atención', served: 'Completado',
    no_show: 'Ausente', since: 'Desde la llegada', ticket: 'Turno', position: 'Posición en la cola',
    wait: 'Espera estimada', call: 'Llamar al siguiente cliente', finish: 'Finalizar atención',
    today: 'Atendidos hoy', noShows: 'Ausencias de hoy',
    recent: 'Llegadas en las últimas 24 h', localDay: 'Día local', controls: 'Controles de la cola',
    empty: 'La cola está vacía', emptyActivity: 'No hay actividad en la cola',
  },
  ht: {
    search: 'Non, tikè oswa sèvis', clear: 'Retire filtè yo', all: 'Tout estati yo',
    count: (shown: number, total: number) => `${shown} sou ${total} parèt`,
    filtered: 'Retire filtè yo pou rele pwochen kliyan an nan lòd liy lan.',
    active: 'Liy aktyèl la', waiting: 'Ap tann', serving: 'Ap resevwa sèvis', served: 'Fini',
    no_show: 'Pa vini', since: 'Depi lè li rive', ticket: 'Tikè', position: 'Plas nan liy lan',
    wait: 'Tan datant estime', call: 'Rele pwochen kliyan an', finish: 'Fini sèvis la',
    today: 'Kliyan ki jwenn sèvis jodi a', noShows: 'Absans jodi a',
    recent: 'Rive nan dènye 24 èdtan yo', localDay: 'Jounen lokal la', controls: 'Kontwòl liy lan',
    empty: 'Liy lan vid', emptyActivity: 'Pa gen aktivite nan liy lan',
  },
  pt: {
    search: 'Nome, senha ou serviço', clear: 'Limpar filtros', all: 'Todos os status',
    count: (shown: number, total: number) => `Exibindo ${shown} de ${total}`,
    filtered: 'Limpe os filtros para chamar o próximo cliente na ordem da fila.',
    active: 'Fila atual', waiting: 'Aguardando', serving: 'Em atendimento', served: 'Concluído',
    no_show: 'Ausente', since: 'Desde a chegada', ticket: 'Senha', position: 'Posição na fila',
    wait: 'Espera estimada', call: 'Chamar próximo cliente', finish: 'Finalizar atendimento',
    today: 'Atendidos hoje', noShows: 'Ausências hoje',
    recent: 'Chegaram nas últimas 24 h', localDay: 'Dia local', controls: 'Controles da fila',
    empty: 'A fila está vazia', emptyActivity: 'Sem atividade na fila',
  },
};

export function useQueueCopy() {
  const { i18n } = useTranslation();
  const language = (i18n.resolvedLanguage || i18n.language).split('-')[0];
  return language === 'es' || language === 'ht' || language === 'pt' ? copy[language] : copy.en;
}
