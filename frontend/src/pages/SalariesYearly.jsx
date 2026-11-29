import { useState, useEffect } from 'react';
import api from '../api';
import PeriodPicker from '../components/PeriodPicker';
import PageTabs from '../components/PageTabs';
import Sar from '../components/Sar';
import { usePeriod } from '../components/period';
import { SALARY_TABS } from '../components/salaryTabs';

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

// Every driver's salary for each month of one year, with the year's total.
// Built from the twelve monthly salary reports; months that have not started yet are left out.
export default function SalariesYearly() {
    const range = usePeriod();
    const { year } = range;
    const [months, setMonths] = useState(null); // twelve monthly reports, null for a month that is not counted
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!year) return;
        let cancelled = false;
        setLoading(true);
        Promise.all(MONTHS.map((_, i) => api.get(`/Salaries?month=${i + 1}&year=${year}`).then(res => res.data)))
            .then(all => { if (!cancelled) setMonths(all.map(m => (m.canPay === false ? null : m))); })
            .catch(() => { if (!cancelled) setMonths(null); })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [year]);

    // One row per driver, in the order they first appear
    const rows = [];
    const byId = new Map();
    (months || []).forEach((m, i) => (m?.drivers || []).forEach(d => {
        if (!byId.has(d.driverId)) {
            byId.set(d.driverId, { driverId: d.driverId, name: d.driverName, cells: Array(12).fill(null), total: 0 });
            rows.push(byId.get(d.driverId));
        }
        const row = byId.get(d.driverId);
        row.cells[i] = { amount: d.totalSalary, paid: d.isPaid };
        row.total += d.totalSalary;
    }));
    const monthTotals = MONTHS.map((_, i) => (months?.[i] ? rows.reduce((sum, r) => sum + (r.cells[i]?.amount || 0), 0) : null));
    const grandTotal = rows.reduce((sum, r) => sum + r.total, 0);
    const hasUnpaid = rows.some(r => r.cells.some(cell => cell && !cell.paid && cell.amount > 0));

    const c = { border: '1px solid var(--border-color)', padding: '8px 6px', textAlign: 'center' };
    const hdr = { background: 'var(--gray-200)', fontWeight: 700 };
    const grd = { background: 'var(--gray-800)', color: '#fff', fontWeight: 800 };

    return (
        <div className="print-landscape" style={{ margin: '0 auto', padding: '1rem' }}>
            <PageTabs tabs={SALARY_TABS} />
            <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
                <h2 style={{ marginBottom: '0.5rem' }}>كشف الرواتب - سنوي</h2>
                <PeriodPicker period="yearly" value={range}>
                    <button className="btn btn-primary no-print" onClick={() => window.print()} style={{ marginRight: 'auto', marginTop: '14px' }}>طباعة</button>
                </PeriodPicker>
            </div>

            <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                    <thead>
                        <tr style={hdr}>
                            <th style={c}>#</th>
                            <th style={c}>السائق</th>
                            {MONTHS.map(name => <th key={name} style={c}>{name}</th>)}
                            <th style={c}>إجمالي السنة</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((r, i) => (
                            <tr key={r.driverId}>
                                <td style={c}>{i + 1}</td>
                                <td style={{ ...c, textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap' }}>{r.name}</td>
                                {r.cells.map((cell, m) => (
                                    <td key={m} style={{ ...c, ...(cell && !cell.paid ? { color: 'var(--text-muted)' } : {}) }}>
                                        {cell ? <><Sar value={cell.amount} />{!cell.paid && cell.amount > 0 && ' *'}</> : '—'}
                                    </td>
                                ))}
                                <td style={{ ...c, fontWeight: 800 }}><Sar value={r.total} /></td>
                            </tr>
                        ))}
                        {rows.length === 0 && (
                            <tr><td style={{ ...c, padding: '2rem', color: 'var(--gray-400)' }} colSpan="15">{loading ? 'جاري التحميل...' : 'لا توجد بيانات'}</td></tr>
                        )}
                    </tbody>
                    {rows.length > 0 && (
                        <tfoot>
                            <tr style={grd}>
                                <td style={{ ...c, border: 'none' }} colSpan="2">الإجمالي</td>
                                {monthTotals.map((v, m) => <td key={m} style={{ ...c, border: 'none' }}>{v === null ? '—' : <Sar value={v} />}</td>)}
                                <td style={{ ...c, border: 'none' }}><Sar value={grandTotal} /></td>
                            </tr>
                        </tfoot>
                    )}
                </table>
            </div>
            {hasUnpaid && (
                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '10px' }}>
                    * راتب لم يُصرف بعد، محسوب بقيمته الحالية وقد يتغير حتى يُصرف.
                </div>
            )}
        </div>
    );
}
