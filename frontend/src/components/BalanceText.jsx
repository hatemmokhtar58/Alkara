import Sar from './Sar';

// A customer's balance in words. Positive = the customer owes, negative = the customer paid in advance.
// "Debt" is said only when there is one.
export default function BalanceText({ value }) {
    const balance = Math.round(Number(value || 0));
    if (balance > 0) return <span style={{ color: 'var(--danger-darker)', fontWeight: 700 }}>مديونية <Sar value={balance} /></span>;
    if (balance < 0) return <span style={{ color: 'var(--success-darker)', fontWeight: 700 }}>له رصيد <Sar value={-balance} /></span>;
    return <span style={{ color: 'var(--gray-500)', fontWeight: 700 }}>لا يوجد</span>;
}
