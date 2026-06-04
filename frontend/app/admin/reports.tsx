import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { 
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { AdministrativeRequest, requestService } from '../../lib/requestService';

const COLORS = {
  primary: '#0F172A',
  primaryDark: '#020617',
  primarySoft: '#334155',
  accent: '#3B82F6',
  bg: '#F8FAFC',
  white: '#FFFFFF',
  text: '#1E293B',
  muted: '#64748B',
  line: '#E2E8F0',
  success: '#10B981',
  warning: '#F59E0B',
  danger: '#EF4444',
};

const CATEGORY_META = {
  visitors: { title: 'Ingreso Visitantes', icon: 'people-circle-outline', color: '#E63946', desc: 'Registros y accesos de personal externo.' },
  rooms: { title: 'Uso de Salas', icon: 'business', color: '#7209B7', desc: 'Reservas y ocupación de espacios.' },
  transport: { title: 'Gasto Transporte', icon: 'car', color: '#0077B6', desc: 'Solicitudes de vehículos oficiales.' },
  maintenance: { title: 'Incidentes Locativos', icon: 'build', color: '#2A9D8F', desc: 'Mantenimientos y reportes resueltos.' },
  parking: { title: 'Parqueadero', icon: 'navigate-circle-outline', color: '#F4A261', desc: 'Cupos y accesos de parqueadero.' },
} as const;

type CategoryKey = keyof typeof CATEGORY_META;

type MonthOption = {
  key: string;
  label: string;
  shortLabel: string;
  startDate: Date;
  endDate: Date;
};

type ReportStats = {
  total: number;
  resolved: number;
  active: number;
  uniqueUsers: number;
  effectiveness: number;
  averageResponseDays: number;
  byCategory: Record<CategoryKey, number>;
};

const formatMonthLabel = (date: Date, month: 'long' | 'short' = 'long') => (
  date.toLocaleDateString('es-CO', { month, year: 'numeric' })
);

const buildMonthOptions = () => {
  const current = new Date();
  current.setDate(1);
  current.setHours(0, 0, 0, 0);

  return Array.from({ length: 12 }, (_, index) => {
    const startDate = new Date(current.getFullYear(), current.getMonth() - index, 1);
    const endDate = new Date(startDate.getFullYear(), startDate.getMonth() + 1, 1);

    return {
      key: `${startDate.getFullYear()}-${String(startDate.getMonth() + 1).padStart(2, '0')}`,
      label: formatMonthLabel(startDate),
      shortLabel: formatMonthLabel(startDate, 'short'),
      startDate,
      endDate,
    };
  });
};

const getDaysBetween = (start: string, end: string) => {
  const diff = new Date(end).getTime() - new Date(start).getTime();
  return Math.max(diff / (1000 * 60 * 60 * 24), 0);
};

const escapeCsv = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;

export default function AdminReports() {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 1024;
  const monthOptions = useMemo(() => buildMonthOptions(), []);
  const [selectedMonthKey, setSelectedMonthKey] = useState(monthOptions[0].key);
  const [requests, setRequests] = useState<AdministrativeRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  const selectedMonth = monthOptions.find(month => month.key === selectedMonthKey) || monthOptions[0];

  const reportRangeLabel = `${selectedMonth.startDate.toLocaleDateString('es-CO')} - ${new Date(selectedMonth.endDate.getTime() - 1).toLocaleDateString('es-CO')}`;

  const fetchReportData = useCallback(async () => {
    try {
      setLoading(true);
      const data = await requestService.getByDateRange(
        selectedMonth.startDate.toISOString(),
        selectedMonth.endDate.toISOString(),
      );
      setRequests(data);
      setLastSyncedAt(new Date());
    } catch (error) {
      console.error('Error fetching report data:', error);
      Alert.alert('No se pudo cargar el reporte', 'Verifique la conexión con la base de datos e inténtelo nuevamente.');
    } finally {
      setLoading(false);
    }
  }, [selectedMonth.startDate, selectedMonth.endDate]);

  useEffect(() => {
    fetchReportData();
  }, [fetchReportData]);

  const reportStats = useMemo(() => {
    const resolvedRequests = requests.filter(request => request.status === 'resuelto');
    const activeRequests = requests.filter(request => !['resuelto', 'rechazado'].includes(request.status));
    const uniqueUsers = new Set(requests.map(request => request.user_id).filter(Boolean)).size;
    const averageResponseDays = resolvedRequests.length === 0
      ? 0
      : resolvedRequests.reduce((sum, request) => sum + getDaysBetween(request.created_at, request.updated_at), 0) / resolvedRequests.length;

    const byCategory = Object.keys(CATEGORY_META).reduce((acc, key) => {
      acc[key as CategoryKey] = requests.filter(request => request.category === key).length;
      return acc;
    }, {} as Record<CategoryKey, number>);

    return {
      total: requests.length,
      resolved: resolvedRequests.length,
      active: activeRequests.length,
      uniqueUsers,
      effectiveness: requests.length === 0 ? 0 : Math.round((resolvedRequests.length / requests.length) * 100),
      averageResponseDays: Number(averageResponseDays.toFixed(1)),
      byCategory,
    };
  }, [requests]);

  const handleGenerateReport = () => {
    const header = ['ID', 'Fecha', 'Categoria', 'Titulo', 'Estado', 'Prioridad', 'Usuario'];
    const rows = requests.map(request => [
      request.id,
      new Date(request.created_at).toLocaleString('es-CO'),
      request.category,
      request.title,
      request.status,
      request.priority,
      request.user_id,
    ]);
    const summaryRows = [
      ['Mes', selectedMonth.label],
      ['Rango consultado en BD', reportRangeLabel],
      ['Fuente', 'Supabase: administrative_requests'],
      ['Total solicitudes', reportStats.total],
      ['Resueltas', reportStats.resolved],
      ['Activas', reportStats.active],
      ['Efectividad', `${reportStats.effectiveness}%`],
      ['Tiempo promedio respuesta', `${reportStats.averageResponseDays} dias`],
      ['Usuarios', reportStats.uniqueUsers],
    ];
    const csv = [
      ['Reporte consolidado', selectedMonth.label].map(escapeCsv).join(','),
      '',
      ...summaryRows.map(row => row.map(escapeCsv).join(',')),
      '',
      header.map(escapeCsv).join(','),
      ...rows.map(row => row.map(escapeCsv).join(',')),
    ].join('\n');

    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `reporte-administrativo-${selectedMonth.key}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      return;
    }

    Alert.alert(
      `Reporte ${selectedMonth.label}`,
      `Solicitudes: ${reportStats.total}\nResueltas: ${reportStats.resolved}\nActivas: ${reportStats.active}\nEfectividad: ${reportStats.effectiveness}%`,
    );
  };

  return (
    <View style={styles.container}>
      <View style={{ flex: 1, flexDirection: isDesktop ? 'row' : 'column' }}>
        {isDesktop && <Sidebar />}

        <ScrollView 
          style={{ flex: 1 }}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <HeroSection isDesktop={isDesktop} selectedMonth={selectedMonth.label} />
          
          <View style={styles.contentPadding}>
            <MonthSelector
              months={monthOptions}
              selectedKey={selectedMonthKey}
              onSelect={setSelectedMonthKey}
              loading={loading}
            />

            <KPISection stats={reportStats} loading={loading} />

            <View style={styles.sectionHeader}>
              <View>
                <Text style={styles.sectionKicker}>INFORMES</Text>
                <Text style={styles.sectionTitle}>Analítica & Reportes</Text>
              </View>
              <TouchableOpacity style={styles.refreshBtn} onPress={fetchReportData} disabled={loading}>
                <Ionicons name="refresh" size={18} color={COLORS.accent} />
                <Text style={styles.refreshText}>Actualizar BD</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.sourcePanel}>
              <Ionicons name="server-outline" size={18} color={COLORS.accent} />
              <Text style={styles.sourceText}>
                Datos del mes seleccionado consultados directamente desde la tabla administrative_requests de Supabase.
                {lastSyncedAt ? ` Última consulta: ${lastSyncedAt.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}.` : ''}
              </Text>
            </View>

            <View style={styles.grid}>
              {(Object.keys(CATEGORY_META) as CategoryKey[]).map(category => (
                <ReportCard
                  key={category}
                  title={CATEGORY_META[category].title}
                  icon={CATEGORY_META[category].icon}
                  color={CATEGORY_META[category].color}
                  desc={CATEGORY_META[category].desc}
                  count={reportStats.byCategory[category]}
                />
              ))}
            </View>

            <TouchableOpacity style={styles.generateBtn} onPress={handleGenerateReport} disabled={loading}>
              <LinearGradient
                colors={[COLORS.primary, COLORS.primarySoft]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.generateGradient, loading && styles.disabled]}
              >
                <Ionicons name="download-outline" size={24} color={COLORS.white} />
                <Text style={styles.generateText}>Generar Reporte Consolidado ({selectedMonth.shortLabel})</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

function Sidebar() {
  return (
    <View style={styles.sidebar}>
      <LinearGradient colors={[COLORS.primary, COLORS.primaryDark]} style={StyleSheet.absoluteFill} />
      <View style={styles.sidebarContent}>
        <View style={styles.logoCircle}>
          <Ionicons name="bar-chart-outline" size={40} color={COLORS.white} />
        </View>
        <Text style={styles.sideTitle}>Analítica & Reportes</Text>
        <Text style={styles.sideSubTitle}>Gestión mensual</Text>
        <View style={styles.sideDivider} />
        <Text style={styles.sideDesc}>
          Analice el rendimiento de los servicios administrativos y optimice los recursos institucionales con datos en vivo desde la base de datos.
        </Text>
      </View>
    </View>
  );
}

function HeroSection({ isDesktop, selectedMonth }: { isDesktop: boolean; selectedMonth: string }) {
  return (
    <View style={styles.hero}>
      <LinearGradient 
        colors={[COLORS.primaryDark, '#1E293B']} 
        style={StyleSheet.absoluteFill} 
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      />
      <View style={[styles.heroInner, !isDesktop && { paddingTop: 40 }]}>
        <Text style={styles.heroKicker}>REPORTE Y ESTADÍSTICA</Text>
        <Text style={styles.heroTitle}>Informes de Gestión</Text>
        <Text style={styles.heroSub}>Datos administrativos de {selectedMonth}</Text>
      </View>
    </View>
  );
}

function MonthSelector({ months, selectedKey, onSelect, loading }: { months: MonthOption[]; selectedKey: string; onSelect: (key: string) => void; loading: boolean }) {
  return (
    <View style={styles.monthPanel}>
      <View style={styles.monthHeader}>
        <View>
          <Text style={styles.sectionKicker}>PERIODO</Text>
          <Text style={styles.monthTitle}>Seleccionar mes del reporte</Text>
        </View>
        {loading && <Text style={styles.loadingText}>Consultando BD...</Text>}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.monthList}>
        {months.map(month => {
          const active = month.key === selectedKey;
          return (
            <TouchableOpacity
              key={month.key}
              style={[styles.monthChip, active && styles.monthChipActive]}
              onPress={() => onSelect(month.key)}
              disabled={loading && !active}
            >
              <Ionicons name="calendar-outline" size={16} color={active ? COLORS.white : COLORS.accent} />
              <Text style={[styles.monthChipText, active && styles.monthChipTextActive]}>{month.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

function KPISection({ stats, loading }: { stats: ReportStats; loading: boolean }) {
  const display = loading ? '...' : undefined;

  return (
    <View style={styles.kpiRow}>
      <KPICard label="Efectividad" value={display || `${stats.effectiveness}%`} color={COLORS.success} icon="trending-up" />
      <KPICard label="T. Respuesta" value={display || `${stats.averageResponseDays}d`} color={COLORS.accent} icon="time" />
      <KPICard label="Usuarios" value={display || String(stats.uniqueUsers)} color={COLORS.primarySoft} icon="people" />
      <KPICard label="Solicitudes" value={display || String(stats.total)} color={COLORS.warning} icon="file-tray-full" />
    </View>
  );
}

function KPICard({ label, value, color, icon }: { label: string; value: string; color: string; icon: any }) {
  return (
    <View style={styles.kpiCard}>
      <View style={[styles.kpiIcon, { backgroundColor: `${color}15` }]}>
        <Ionicons name={icon} size={20} color={color} />
      </View>
      <Text style={styles.kpiValue}>{value}</Text>
      <Text style={styles.kpiLabel}>{label}</Text>
    </View>
  );
}

function ReportCard({ title, icon, color, desc, count }: { title: string; icon: any; color: string; desc: string; count: number }) {
  return (
    <TouchableOpacity style={styles.card}>
      <BlurView intensity={20} tint="light" style={StyleSheet.absoluteFill} />
      <View style={[styles.iconBox, { backgroundColor: color + '15' }]}>
        <Ionicons name={icon} size={28} color={color} />
      </View>
      <View style={{ flex: 1 }}>
        <View style={styles.cardTitleRow}>
          <Text style={styles.cardTitle}>{title}</Text>
          <Text style={[styles.cardCount, { color }]}>{count}</Text>
        </View>
        <Text style={styles.cardDesc} numberOfLines={2}>{desc}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={COLORS.muted} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  sidebar: { width: 320, height: '100%', overflow: 'hidden' },
  sidebarContent: { flex: 1, padding: 40, justifyContent: 'center' },
  logoCircle: { width: 80, height: 80, borderRadius: 30, backgroundColor: 'rgba(255,255,255,0.15)', justifyContent: 'center', alignItems: 'center', marginBottom: 30 },
  sideTitle: { color: COLORS.white, fontSize: 36, fontWeight: '900' },
  sideSubTitle: { color: COLORS.accent, fontSize: 18, fontWeight: '700', marginTop: 5 },
  sideDivider: { width: 40, height: 4, backgroundColor: COLORS.white, marginVertical: 25, borderRadius: 2 },
  sideDesc: { color: 'rgba(255,255,255,0.8)', fontSize: 16, lineHeight: 24 },

  scrollContent: { paddingBottom: 60 },
  hero: { height: 160, width: '100%', overflow: 'hidden', borderBottomRightRadius: 40 },
  heroInner: { flex: 1, paddingHorizontal: 25, justifyContent: 'center' },
  heroKicker: { color: 'rgba(255,255,255,0.6)', fontSize: 12, fontWeight: '900', letterSpacing: 2 },
  heroTitle: { color: COLORS.white, fontSize: 32, fontWeight: '900', marginTop: 5 },
  heroSub: { color: 'rgba(255,255,255,0.7)', fontSize: 14, marginTop: 5 },

  contentPadding: { paddingHorizontal: 25 },
  monthPanel: { marginTop: 24, backgroundColor: COLORS.white, borderRadius: 24, padding: 18, borderWidth: 1, borderColor: COLORS.line },
  monthHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, alignItems: 'center', marginBottom: 14 },
  monthTitle: { fontSize: 20, fontWeight: '900', color: COLORS.primary, marginTop: 4 },
  loadingText: { color: COLORS.muted, fontSize: 12, fontWeight: '800' },
  monthList: { gap: 10, paddingRight: 4 },
  monthChip: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: COLORS.line, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: COLORS.white },
  monthChipActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  monthChipText: { color: COLORS.primary, fontWeight: '800', textTransform: 'capitalize' },
  monthChipTextActive: { color: COLORS.white },

  kpiRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 20 },
  kpiCard: { flex: 1, minWidth: 135, backgroundColor: COLORS.white, borderRadius: 20, padding: 15, alignItems: 'center', borderWidth: 1, borderColor: COLORS.line },
  kpiIcon: { width: 40, height: 40, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginBottom: 10 },
  kpiValue: { fontSize: 22, fontWeight: '900', color: COLORS.primary },
  kpiLabel: { fontSize: 11, fontWeight: '700', color: COLORS.muted, marginTop: 2 },

  sectionHeader: { marginTop: 35, marginBottom: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 },
  sectionKicker: { color: COLORS.accent, fontWeight: '900', fontSize: 11, letterSpacing: 2 },
  sectionTitle: { fontSize: 26, fontWeight: '900', color: COLORS.primary, marginTop: 4 },
  refreshBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#EFF6FF', paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12 },
  refreshText: { color: COLORS.accent, fontWeight: '900', fontSize: 12 },
  sourcePanel: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', borderRadius: 16, padding: 14, marginBottom: 18 },
  sourceText: { flex: 1, color: COLORS.primarySoft, fontSize: 13, lineHeight: 19, fontWeight: '700' },

  grid: { gap: 15 },
  card: { backgroundColor: COLORS.white, borderRadius: 24, padding: 20, flexDirection: 'row', alignItems: 'center', gap: 18, borderWidth: 1, borderColor: COLORS.line, overflow: 'hidden',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.05, shadowRadius: 10 },
      android: { elevation: 3 },
      web: { boxShadow: '0 4px 15px rgba(0,0,0,0.05)' }
    })
  },
  iconBox: { width: 60, height: 60, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
  cardTitleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  cardTitle: { fontSize: 17, fontWeight: '800', color: COLORS.primary },
  cardCount: { fontSize: 24, fontWeight: '900' },
  cardDesc: { fontSize: 13, color: COLORS.muted, marginTop: 4, fontWeight: '500' },

  generateBtn: { marginTop: 40, borderRadius: 20, overflow: 'hidden' },
  generateGradient: { minHeight: 64, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 14 },
  generateText: { color: COLORS.white, fontSize: 16, fontWeight: '800', textAlign: 'center' },
  disabled: { opacity: 0.7 },
});
