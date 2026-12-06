import { useState, useEffect, useCallback } from 'react';
import api from '../api';
import PremiumSelect from '../components/PremiumSelect';
import { useTranslation } from 'react-i18next';

import { useToast } from '../context/ToastContext';
import Sar from '../components/Sar';
import { canCorrect, hasPermission } from '../utils/permissions';

const DEPOSIT_TYPES = ['CashDeposit', 'TransferDeposit'];

const Wallet = () => {
    const { t, i18n } = useTranslation();
    const { showToast } = useToast();
    const locale = i18n.language === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-US';
    const [customers, setCustomers] = useState([]);
    const [selectedCustomer, setSelectedCustomer] = useState('');
    const [walletData, setWalletData] = useState({ balance: 0, transactions: [] });
    
    // Deposit Form
    const [depositAmount, setDepositAmount] = useState('');
    const [depositNote, setDepositNote] = useState('');
    const [depositMethod, setDepositMethod] = useState('Cash');
    const allowDelete = canCorrect();

    const fetchCustomers = useCallback(() => {
        api.get('/Customers').then(res => setCustomers(res.data)).catch(console.error);
    }, []);

    useEffect(() => { fetchCustomers(); }, [fetchCustomers]);

    const fetchWalletInfo = useCallback(() => {
        if (!selectedCustomer) {
            setWalletData({ balance: 0, transactions: [] });
            return;
        }
        api.get(`/Wallet/${selectedCustomer}`)
            .then(res => setWalletData(res.data))
            .catch(() => {});
    }, [selectedCustomer]);

    useEffect(() => { fetchWalletInfo(); }, [fetchWalletInfo]);

    const handleDeposit = async (e) => {
        e.preventDefault();
        try {
            await api.post('/Wallet/Deposit', {
                customerId: parseInt(selectedCustomer),
                amount: parseFloat(depositAmount),
                method: depositMethod,
                note: depositNote
            });
            showToast(t('Common.Success'), 'success');
            setDepositAmount('');
            setDepositNote('');
            setDepositMethod('Cash');
            fetchWalletInfo();
            fetchCustomers();
        } catch (err) {
            console.error(err);
        }
    };


    const deleteDeposit = async (entry) => {
        if (!window.confirm(`هل تريد حذف هذا الإيداع (${Math.abs(entry.amount)})؟ سيتغير رصيد العميل ويبقى الحذف مسجلاً في سجل التعديلات.`)) return;
        try {
            await api.delete(`/Wallet/transactions/${entry.id}`);
            showToast('تم حذف الإيداع', 'success');
            fetchWalletInfo();
            fetchCustomers();
        } catch {
            // shown by the global error handler
        }
    };

    const formatDate = (timeStr) => {
        if (!timeStr) return '-';
        const date = new Date(timeStr);
        return date.toLocaleTimeString(locale, { timeZone: 'Asia/Riyadh', hour: '2-digit', minute:'2-digit' }) + ' ' + date.toLocaleDateString(locale, { timeZone: 'Asia/Riyadh' });
    };

    return (
        <div>
            <h1 className="page-title">{t('Wallet.Title')}</h1>
            
            <div className="card" style={{ marginBottom: '2rem' }}>
                <h3 className="card-title">{t('Wallet.SelectCustomer')}</h3>
                <div className="form-group" style={{ maxWidth: '400px' }}>
                    <PremiumSelect 
                        options={customers.map(c => ({value: c.id, label: `${c.name} (${c.phone})`}))}
                        value={selectedCustomer}
                        onChange={setSelectedCustomer}
                        placeholder={t('Wallet.SelectCustomerPh')}
                    />
                </div>
            </div>

            {!selectedCustomer && (() => {
                // Customers who owe first (biggest debt on top), then those with credit
                const open = customers.filter(c => c.walletBalance !== 0)
                    .sort((a, b) => b.walletBalance - a.walletBalance);
                const money = (v) => <Sar value={Math.abs(v)} />;
                return (
                    <div className="card">
                        <h3 className="card-title">أرصدة العملاء</h3>
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>العميل</th>
                                    <th>الجوال</th>
                                    <th>الرصيد</th>
                                    <th></th>
                                </tr>
                            </thead>
                            <tbody>
                                {open.map(c => (
                                    <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => setSelectedCustomer(c.id)}>
                                        <td style={{ fontWeight: 700 }}>{c.name}</td>
                                        <td dir="ltr" style={{ textAlign: 'right' }}>{c.phone}</td>
                                        <td style={{ fontWeight: 700, color: c.walletBalance > 0 ? 'var(--danger-color)' : 'var(--success-color)' }}>
                                            {money(c.walletBalance)} {c.walletBalance > 0 ? 'مديونية عليه' : 'رصيد له'}
                                        </td>
                                        <td><button type="button" className="btn btn-primary" style={{ padding: '3px 12px', fontSize: '0.75rem' }}>فتح المحفظة</button></td>
                                    </tr>
                                ))}
                                {open.length === 0 && <tr><td colSpan="4" style={{ textAlign: 'center', color: 'var(--gray-400)' }}>لا يوجد عميل عليه مبلغ أو له رصيد</td></tr>}
                            </tbody>
                        </table>
                    </div>
                );
            })()}

            {selectedCustomer && (
                <>
                    <button type="button" className="btn no-print" style={{ marginBottom: '1rem' }} onClick={() => setSelectedCustomer('')}>→ العودة إلى قائمة العملاء</button>
                    <div className="card" style={{ marginBottom: '2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--primary-gradient)', color: 'white' }}>
                        <div>
                            <h3 style={{ marginBottom: '0.5rem', opacity: 0.9 }}>{t('Wallet.Balance')}</h3>
                            <div style={{ fontSize: '2.5rem', fontWeight: 'bold', color: walletData.balance > 0 ? '#ffcccc' : (walletData.balance < 0 ? '#ccffcc' : 'white') }}>
                                {Math.abs(walletData.balance)} <span style={{fontSize: '1rem'}}>{t('Dashboard.Currency')}</span>
                            </div>
                            <div style={{ opacity: 0.9 }}>
                                {walletData.balance > 0 ? t('Statements.Customer.Owes') : walletData.balance < 0 ? t('Statements.Customer.Owed') : t('Statements.Customer.Settled')}
                            </div>
                        </div>
                        {hasPermission('wallet-deposit') && (
                        <div style={{ background: 'white', padding: '1.5rem', borderRadius: 'var(--radius-md)', color: 'black', width: '350px' }}>
                            <h4 style={{ marginBottom: '1rem', color: 'var(--text-main)' }}>{t('Wallet.DepositTitle')}</h4>
                            <form onSubmit={handleDeposit}>
                                <div className="form-group">
                                    <input type="number" step="0.01" placeholder={t('Wallet.Amount')} className="form-control" value={depositAmount} onChange={e => setDepositAmount(e.target.value)} required />
                                </div>
                                <div className="form-group">
                                    <label className="form-label" style={{ fontSize: '0.85rem', color: 'var(--gray-600)' }}>{t('Wallet.NoteLabel')}</label>
                                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                                        <button type="button" onClick={() => { setDepositMethod('Cash'); setDepositNote(t('Wallet.NoteCashDriver')); }}
                                            style={{
                                                flex: 1, padding: '8px 12px', borderRadius: '8px', fontWeight: '700', fontSize: '0.9rem',
                                                fontFamily: 'inherit', cursor: 'pointer', transition: 'all 0.2s',
                                                background: depositMethod === 'Cash' ? 'var(--primary-color)' : 'var(--gray-100)',
                                                color: depositMethod === 'Cash' ? 'white' : 'var(--gray-700)',
                                                border: `2px solid ${depositMethod === 'Cash' ? 'var(--primary-color)' : 'var(--gray-200)'}`
                                            }}>
                                            💰 {t('Wallet.NoteCashDriver')}
                                        </button>
                                        <button type="button" onClick={() => { setDepositMethod('Transfer'); setDepositNote(t('Wallet.NoteTransferAdmin')); }}
                                            style={{
                                                flex: 1, padding: '8px 12px', borderRadius: '8px', fontWeight: '700', fontSize: '0.9rem',
                                                fontFamily: 'inherit', cursor: 'pointer', transition: 'all 0.2s',
                                                background: depositMethod === 'Transfer' ? 'var(--primary-color)' : 'var(--gray-100)',
                                                color: depositMethod === 'Transfer' ? 'white' : 'var(--gray-700)',
                                                border: `2px solid ${depositMethod === 'Transfer' ? 'var(--primary-color)' : 'var(--gray-200)'}`
                                            }}>
                                            🏦 {t('Wallet.NoteTransferAdmin')}
                                        </button>
                                    </div>
                                </div>
                                <button type="submit" className="btn btn-primary" style={{width: '100%', padding: '0.8rem'}}>{t('Wallet.DepositBtn')}</button>
                            </form>
                        </div>
                        )}
                    </div>

                    <h3 className="page-title" style={{fontSize: '1.3rem'}}>{t('Wallet.LogTitle')}</h3>
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>{t('Wallet.CustomerName')}</th>
                                <th>{t('Wallet.Date')}</th>
                                <th>{t('Wallet.Type')}</th>
                                <th>{t('Wallet.Amount')}</th>
                                <th>{t('Wallet.Details')}</th>
                                <th>{t('Wallet.TripId')}</th>
                                <th>بواسطة</th>
                                {allowDelete && <th></th>}
                            </tr>
                        </thead>
                        <tbody>
                            {walletData.transactions.map(tData => {
                                // Positive = charged to the customer, negative = paid by the customer
                                const isPayment = tData.amount < 0;
                                const customerObj = customers.find(c => c.id === parseInt(selectedCustomer));
                                return (
                                    <tr key={tData.id}>
                                        <td><span className="badge" style={{background: 'var(--gray-200)', color: 'var(--gray-800)'}}>{customerObj ? customerObj.name : '-'}</span></td>
                                        <td>{formatDate(tData.transactionDate)}</td>
                                        <td>
                                            {isPayment ? <span className="badge badge-success">{t('Wallet.DepositBadge')}</span> : <span className="badge badge-warning">{t('Wallet.TripBadge')}</span>}
                                        </td>
                                        <td style={{fontWeight: 'bold', color: isPayment ? 'var(--success-color)' : 'var(--danger-color)'}}>
                                            {isPayment ? `+${Math.abs(tData.amount)}` : `-${tData.amount}`} {t('Dashboard.Currency')}
                                        </td>
                                        <td>{tData.description}</td>
                                        <td>{tData.tripId ? `#${tData.tripId}` : '-'}</td>
                                        <td style={{ color: 'var(--gray-500)', fontSize: '0.85rem' }}>{tData.createdBy || '-'}</td>
                                        {allowDelete && <td>{DEPOSIT_TYPES.includes(tData.type) && <button type="button" className="btn btn-danger" style={{ padding: '3px 10px', fontSize: '0.75rem' }} onClick={() => deleteDeposit(tData)}>حذف</button>}</td>}
                                    </tr>
                                );
                            })}
                            {walletData.transactions.length === 0 && <tr><td colSpan={allowDelete ? 8 : 7} style={{textAlign:'center'}}>{t('Wallet.Empty')}</td></tr>}
                        </tbody>
                    </table>
                </>
            )}
        </div>
    );
};

export default Wallet;
