import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../api';
import { normalizeSaudiMobile } from '../utils/phone';
import { useToast } from '../context/ToastContext';
import PremiumSelect from '../components/PremiumSelect';
import { Link } from 'react-router-dom';
import BalanceText from '../components/BalanceText';
import { hasPermission } from '../utils/permissions';

// The summary cards on the dashboard are for admins only.
const isAdmin = () => {
    try { return JSON.parse(localStorage.getItem('user') || '{}').role === 'Admin'; } catch { return false; }
};
// Trip times arrive as Saudi time with an offset; a datetime-local input takes the first 16 characters.
const toTimeInput = (v) => (v ? String(v).slice(0, 16) : '');
const TIME_FIELDS = [['requestTime', 'وقت الحجز'], ['departedAt', 'وقت الخروج'], ['startTime', 'وقت المباشرة']];
const money = (v) => Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 0 });

const Dashboard = () => {
    const { t, i18n } = useTranslation();
    const locale = i18n.language === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-US';
    const { showToast } = useToast();

    const [selectedDriverId, setSelectedDriverId] = useState(null);
    const [drivers, setDrivers] = useState([]);
    const [trips, setTrips] = useState([]);
    const [cars, setCars] = useState([]);
    const [customers, setCustomers] = useState([]);
    const [actionLoading, setActionLoading] = useState(false);
    const [loading, setLoading] = useState(true);
    const [today, setToday] = useState(null); // summary cards

    // Close trip modal
    const [closeModalOpen, setCloseModalOpen] = useState(false);
    const [closingTrip, setClosingTrip] = useState(null);
    const [closePricingType, setClosePricingType] = useState('Hourly');
    const [closeFixedPrice, setCloseFixedPrice] = useState('');
    const [closeHourlyRate, setCloseHourlyRate] = useState('');
    const [closePaymentMethod, setClosePaymentMethod] = useState('Cash');
    const [closeDiscount, setCloseDiscount] = useState('');
    const [closeExtra, setCloseExtra] = useState('');
    const [closeNotes, setCloseNotes] = useState('');
    const [closePaidAmount, setClosePaidAmount] = useState('');
    const [closeCollectionAmount, setCloseCollectionAmount] = useState('');
    const [closeTimes, setCloseTimes] = useState({}); // an admin's corrections to the trip's times

    // Create trip modal
    const [createModalOpen, setCreateModalOpen] = useState(false);
    const [newPhone, setNewPhone] = useState('');
    const [foundCustomer, setFoundCustomer] = useState(null); // null = not searched, false = new, object = found
    const [newCustomerName, setNewCustomerName] = useState('');
    const [newCarId, setNewCarId] = useState('');
    const [newPickup, setNewPickup] = useState('');
    const [newDropoff, setNewDropoff] = useState('');
    const [newPricingType, setNewPricingType] = useState('Hourly');
    const [newHourlyRate, setNewHourlyRate] = useState('');
    const [newFixedPrice, setNewFixedPrice] = useState('');

    // SMS Toggle (Admin only)
    const [smsEnabled, setSmsEnabled] = useState(false); // مقفول مؤقتاً - تست
    const toggleSms = () => {
        setSmsEnabled(prev => {
            localStorage.setItem('smsEnabled', String(!prev));
            return !prev;
        });
    };

    useEffect(() => {
        fetchAll();
        const interval = setInterval(fetchAll, 30000);
        return () => clearInterval(interval);
    }, []);

    const fetchAll = async () => {
        try {
            const [driversRes, tripsRes, carsRes, customersRes] = await Promise.all([
                api.get('/Drivers'),
                api.get('/Trips?status=Scheduled,Ongoing'),
                api.get('/Cars'),
                api.get('/Customers')
            ]);
            setDrivers(driversRes.data);
            setTrips(tripsRes.data);
            setCars(carsRes.data);
            setCustomers(customersRes.data);
            if (isAdmin()) api.get('/Reports/today').then(res => setToday(res.data)).catch(() => setToday(null));
        } catch (err) {
            console.error("Error fetching dashboard data", err);
        } finally {
            setLoading(false);
        }
    };

    const formatTime = (dt) => {
        if (!dt) return '--';
        return new Date(dt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    };

    const getDriverRows = () => {
        return drivers.map(driver => {
            const activeTrip = trips.find(t =>
                t.driverId === driver.id && (t.status === 'Ongoing' || t.status === 'Scheduled')
            );
            let customer = null;
            let car = null;
            if (activeTrip) {
                customer = activeTrip.customer || customers.find(c => c.id === activeTrip.customerId);
                car = activeTrip.car || cars.find(c => c.id === activeTrip.carId);
            } else {
                car = cars.find(c => c.id === driver.carId);
            }
            return { driver, trip: activeTrip, customer, car };
        });
    };

    const getStatusBadge = (driver, trip) => {
        if (trip?.status === 'Ongoing') return <span className="status-badge status-ongoing">{t('Dashboard.StatusBusy')}</span>;
        // A booked trip is "new" until the driver leaves the office, then busy once it starts
        if (trip?.status === 'Scheduled' && trip.departedAt) return <span className="status-badge status-departed">{t('Dashboard.StatusDeparted')}</span>;
        if (trip?.status === 'Scheduled') return <span className="status-badge status-scheduled">{t('Dashboard.StatusScheduled')}</span>;
        return <span className="status-badge status-available">{t('Dashboard.StatusAvailable')}</span>;
    };

    const getRate = (trip) => {
        if (!trip) return '—';
        if (trip.pricingType === 'Hourly' && trip.hourlyRate) return `${trip.hourlyRate} ${t('Dashboard.PerHour')}`;
        if (trip.pricingType === 'Fixed' && trip.fixedPrice) return `${trip.fixedPrice} ${t('Dashboard.Currency')}`;
        return '—';
    };

    const getPlateNumber = (car) => car?.plateNumber || '—';

    // === ACTION HANDLERS ===

    // Open create trip modal for selected driver
    const handleOpenCreateModal = (driverId) => {
        const driver = drivers.find(d => d.id === driverId);
        if (!driver) return;
        setSelectedDriverId(driverId);
        setNewPhone('');
        setFoundCustomer(null);
        setNewCustomerName('');
        // Default to the car this driver used last
        setNewCarId(driver.lastCarId || '');
        setNewPickup('');
        setNewDropoff('');
        setNewPricingType('Hourly');
        setNewHourlyRate('');
        setNewFixedPrice('');
        setCreateModalOpen(true);
    };

    // Search customer by phone
    const handlePhoneSearch = (phone) => {
        setNewPhone(phone);
        const normalized = normalizeSaudiMobile(phone);
        if (normalized) {
            const found = customers.find(c => c.phone === normalized);
            if (found) {
                setFoundCustomer(found);
                setNewCustomerName(found.name);
            } else {
                setFoundCustomer(false); // new customer
                setNewCustomerName('');
            }
        } else {
            setFoundCustomer(null);
            setNewCustomerName('');
        }
    };

    // Submit create trip
    const handleCreateTrip = async () => {
        if (!selectedDriverId || !normalizeSaudiMobile(newPhone)) {
            showToast(t('Dashboard.Msg.FillRequired'), 'error');
            return;
        }
        if (!newCarId) {
            showToast('يرجى اختيار سيارة.', 'error');
            return;
        }

        setActionLoading(true);
        try {
            let customerId;

            if (foundCustomer && foundCustomer.id) {
                // Existing customer
                customerId = foundCustomer.id;
            } else {
                // New customer - create first
                if (!newCustomerName.trim()) {
                    showToast(t('Dashboard.Msg.EnterName'), 'error');
                    setActionLoading(false);
                    return;
                }
                const res = await api.post('/Customers', {
                    name: newCustomerName.trim(),
                    phone: newPhone
                });
                customerId = res.data.id;
                // Refresh customers list
                const custRes = await api.get('/Customers');
                setCustomers(custRes.data);
            }

            await api.post('/Trips' + (!smsEnabled ? '?skipSms=true' : ''), {
                customerId: customerId,
                driverId: selectedDriverId,
                carId: parseInt(newCarId),
                pricingType: newPricingType || null,
                fixedPrice: newPricingType === 'Fixed' && newFixedPrice ? parseFloat(newFixedPrice) : null,
                hourlyRate: newPricingType === 'Hourly' && newHourlyRate ? parseFloat(newHourlyRate) : null,
                pickupLocation: newPickup || null,
                dropoffLocation: newDropoff || null
            });
            showToast(t('Dashboard.Msg.TripCreated'), 'success');
            setCreateModalOpen(false);
            await fetchAll();
        } catch {
            // The API error message is shown by the global error handler.
        }
        setActionLoading(false);
    };


    // Start Trip (Scheduled → Ongoing)
    const handleStartTrip = async () => {
        const row = driverRows.find(r => r.driver.id === selectedDriverId);
        if (!row?.trip || row.trip.status !== 'Scheduled') return;

        setActionLoading(true);
        try {
            await api.post(`/Trips/${row.trip.id}/start` + (!smsEnabled ? '?skipSms=true' : ''));
            showToast(t('Dashboard.Msg.TripStarted'), 'success');
            await fetchAll();
        } catch {
            // The API error message is shown by the global error handler.
        }
        setActionLoading(false);
    };

    // Open Close Trip Modal (Ongoing → show modal)
    const handleOpenCloseModal = () => {
        const row = driverRows.find(r => r.driver.id === selectedDriverId);
        if (!row?.trip || row.trip.status !== 'Ongoing') return;

        setClosingTrip(row.trip);
        setClosePricingType(row.trip.pricingType || 'Hourly');
        setCloseHourlyRate(row.trip.hourlyRate || '');
        setCloseFixedPrice(row.trip.fixedPrice || '');
        setClosePaymentMethod('Cash');
        setCloseDiscount('');
        setCloseNotes('');
        setClosePaidAmount('');
        setCloseCollectionAmount('');
        setCloseTimes(Object.fromEntries(TIME_FIELDS.map(([key]) => [key, toTimeInput(row.trip[key])])));

        // Auto-calculate extra charge for fixed-price trips exceeding 1 hour
        setCloseExtra('');

        setCloseModalOpen(true);
    };

    // Calculate close modal totals
    const getCloseTotals = () => {
        if (!closingTrip) return { hours: 0, minutes: 0, hoursCost: 0, discount: 0, extra: 0, total: 0 };
        const now = new Date();
        // An admin's corrected start time prices the trip, as it will on the server
        const start = closeTimes.startTime ? new Date(`${closeTimes.startTime}:00+03:00`) : closingTrip.startTime ? new Date(closingTrip.startTime) : now;
        const totalMin = Math.max(0, (now - start) / 60000);
        const hours = Math.floor(totalMin / 60);
        const minutes = Math.round(totalMin % 60);

        let hoursCost = 0;
        if (closePricingType === 'Hourly' && closeHourlyRate) {
            const rate = parseFloat(closeHourlyRate);
            if (totalMin <= 60) {
                hoursCost = rate;
            } else {
                hoursCost = rate + ((totalMin - 60) * (rate / 60));
            }
        } else if (closePricingType === 'Fixed' && closeFixedPrice) {
            hoursCost = parseFloat(closeFixedPrice);
        }

        const discount = parseFloat(closeDiscount) || 0;
        const extra = parseFloat(closeExtra) || 0;
        // Whole riyals, the way the server prices the trip: 50 halalas and above round up
        const base = Math.round(hoursCost);
        return { hours, minutes, hoursCost: base, discount, extra, total: Math.round(Math.max(0, base - discount + extra)) };
    };

    // Submit Close Trip
    const handleCloseTrip = async () => {
        if (!closingTrip) return;
        if (closePaidAmount === '' || closePaidAmount === null || closePaidAmount === undefined) {
            showToast(t('Dashboard.Msg.EnterPaidAmount'), 'error');
            return;
        }
        setActionLoading(true);
        try {
            // The server works out the duration and total itself; this screen only shows a preview.
            const completion = {
                pricingType: closePricingType,
                hourlyRate: closePricingType === 'Hourly' ? Number(closeHourlyRate) : null,
                fixedPrice: closePricingType === 'Fixed' ? Number(closeFixedPrice) : null,
                paymentMethod: closePaymentMethod,
                paidAmount: parseFloat(closePaidAmount) || 0,
                discountType: closeDiscount && parseFloat(closeDiscount) > 0 ? 'Amount' : 'None',
                discountValue: parseFloat(closeDiscount) || 0,
                extraCharge: parseFloat(closeExtra) || 0,
                collectionAmount: parseFloat(closeCollectionAmount) || 0,
                notes: closeNotes || null
            };
            // Save an admin's time corrections first, so the server prices the trip from them
            const times = Object.fromEntries(TIME_FIELDS
                .filter(([key]) => closeTimes[key] && closeTimes[key] !== toTimeInput(closingTrip[key]))
                .map(([key]) => [key, `${closeTimes[key]}:00`]));
            if (isAdmin() && Object.keys(times).length > 0) {
                await api.put(`/Trips/${closingTrip.id}?skipSms=true`, times);
            }
            const res = await api.post(`/Trips/${closingTrip.id}/complete` + (!smsEnabled ? '?skipSms=true' : ''), completion);

            showToast(`${t('Dashboard.Msg.TripClosed')} (${res.data.finalTotal} ${t('Dashboard.Currency')})`, 'success');
            setCloseModalOpen(false);
            setClosingTrip(null);
            await fetchAll();
        } catch {
            // The API error message is shown by the global error handler.
        }
        setActionLoading(false);
    };

    // Cancel Trip
    const handleCancelTrip = async () => {
        const row = driverRows.find(r => r.driver.id === selectedDriverId);
        if (!row?.trip) return;
        if (!window.confirm('تأكيد إلغاء المشوار؟')) return;

        setActionLoading(true);
        try {
            await api.post(`/Trips/${row.trip.id}/cancel` + (!smsEnabled ? '?skipSms=true' : ''));
            showToast(t('Dashboard.Msg.TripCancelled'), 'success');
            await fetchAll();
        } catch {
            // The API error message is shown by the global error handler.
        }
        setActionLoading(false);
    };

    // Depart - خروج السائق من المكتب
    const handleDepart = async () => {
        const row = driverRows.find(r => r.driver.id === selectedDriverId);
        if (!row?.trip) return;

        setActionLoading(true);
        try {
            const res = await api.post(`/Trips/${row.trip.id}/depart` + (!smsEnabled ? '?skipSms=true' : ''));
            showToast(res.data.message || t('Dashboard.Msg.DepartSent'), 'success');
            await fetchAll();
        } catch {
            // The API error message is shown by the global error handler.
        }
        setActionLoading(false);
    };

    const driverRows = getDriverRows();

    // Get selected row info for display
    const selectedRow = driverRows.find(r => r.driver.id === selectedDriverId);

    return (
        <div style={{ animation: 'fadeIn 0.5s ease-out' }}>
            {loading && (
                <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '4rem 0' }}>
                    <div style={{ width: '40px', height: '40px', border: '4px solid var(--gray-200)', borderTopColor: 'var(--primary-color)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                </div>
            )}
            {!loading && <>

            {/* Summary cards */}
            {today && <div className="summary-cards">
                <div className="summary-card">
                    <div className="summary-label">المشاوير الجارية الآن</div>
                    <div className="summary-value">{trips.filter(x => x.status === 'Ongoing').length}</div>
                    <div className="summary-note">والجديدة: {trips.filter(x => x.status === 'Scheduled').length}</div>
                </div>
                <div className="summary-card">
                        <div className="summary-label">إيراد اليوم</div>
                        <div className="summary-value">{money(today.revenue)} <small className="riyal">{t('Dashboard.Currency')}</small></div>
                        <div className="summary-note">المشاوير المكتملة: {today.tripsCount}</div>
                    </div>
                    <Link to="/daily-report" className="summary-card">
                        <div className="summary-label">صافي الصندوق اليوم</div>
                        <div className="summary-value" style={{ color: 'var(--success-color)' }}>{money(today.cashNet)} <small className="riyal">{t('Dashboard.Currency')}</small></div>
                        <div className="summary-note">النقد بعد خصم المصروفات</div>
                    </Link>
                    <Link to="/wallet" className="summary-card">
                        <div className="summary-label">مديونيات العملاء</div>
                        <div className="summary-value" style={{ color: 'var(--danger-color)' }}>{money(today.debt)} <small className="riyal">{t('Dashboard.Currency')}</small></div>
                        <div className="summary-note">عدد العملاء: {today.customersOwing}</div>
                    </Link>
            </div>}

            {/* Drivers Table */}
            <div className="table-responsive" style={{ marginTop: '1rem' }}>
                <table className="data-table drivers-live-table">
                    <colgroup>
                        <col style={{ width: '4%' }} />
                        <col style={{ width: '10%' }} />
                        <col style={{ width: '9%' }} />
                        <col style={{ width: '12%' }} />
                        <col style={{ width: '13%' }} />
                        <col style={{ width: '11%' }} />
                        <col style={{ width: '10%' }} />
                        <col style={{ width: '9%' }} />
                        <col style={{ width: '12%' }} />
                        <col style={{ width: '10%' }} />
                    </colgroup>
                    <thead>
                        <tr>
                            <th>#</th>
                            <th>{t('Dashboard.Col.Driver')}</th>
                            <th>{t('Dashboard.Col.Status')}</th>
                            <th>{t('Dashboard.Col.Customer')}</th>
                            <th>{t('Dashboard.Col.Phone')}</th>
                            <th>{t('Dashboard.Col.Rate')}</th>
                            <th>{t('Dashboard.Col.Departure')}</th>
                            <th>{t('Dashboard.Col.EndTime')}</th>
                            <th>{t('Dashboard.Col.Location')}</th>
                            <th>{t('Dashboard.Col.Car')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {/* data-label and the cell-* classes turn each row into a card on phones (see index.css) */}
                        {driverRows.map((row, idx) => (
                            <tr key={row.driver.id}
                                className={`${row.trip?.status === 'Ongoing' ? 'row-ongoing' : row.trip?.status === 'Scheduled' ? 'row-scheduled' : 'row-free'} ${selectedDriverId === row.driver.id ? 'row-selected' : ''}`}
                                onClick={() => setSelectedDriverId(row.driver.id)}
                                onDoubleClick={() => handleOpenCreateModal(row.driver.id)}
                            >
                                <td className="cell-index" style={{ fontWeight: 'bold', color: 'var(--gray-400)' }}>{idx + 1}</td>
                                <td className="cell-driver" style={{ fontWeight: '600' }}>{row.driver.name}</td>
                                <td className="cell-status">{getStatusBadge(row.driver, row.trip)}</td>
                                <td className="cell-trip cell-wide" data-label={t('Dashboard.Col.Customer')}>{row.customer?.name || '—'}</td>
                                <td className="cell-trip cell-wide cell-mono" data-label={t('Dashboard.Col.Phone')}>
                                    <span dir="ltr">{row.customer?.phone || '—'}</span>
                                </td>
                                <td className="cell-trip" data-label={t('Dashboard.Col.Rate')}>{getRate(row.trip)}</td>
                                <td className="cell-trip" data-label={t('Dashboard.Col.Departure')}>{row.trip?.departedAt ? formatTime(row.trip.departedAt) : '—'}</td>
                                <td className="cell-trip" data-label={t('Dashboard.Col.EndTime')}>{row.trip ? formatTime(row.trip.endTime) : '—'}</td>
                                <td className="cell-trip cell-ellipsis" data-label={t('Dashboard.Col.Location')}>
                                    {row.trip?.dropoffLocation || row.trip?.pickupLocation || '—'}
                                </td>
                                <td className="cell-wide cell-mono" data-label={t('Dashboard.Col.Car')}>
                                    {getPlateNumber(row.car)}
                                </td>
                            </tr>
                        ))}
                        {driverRows.length === 0 && (
                            <tr>
                                <td colSpan="10" style={{ textAlign: 'center', padding: '2rem', color: 'var(--gray-400)' }}>
                                    {t('Dashboard.NoDrivers')}
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            {/* Action Buttons - Fixed at bottom */}
            <div className="dashboard-actions">
                {!selectedDriverId && <div className="dashboard-actions-hint">اختر سائقاً من الجدول لتفعيل الأزرار</div>}
                {/* Each button shows only to users allowed to use it */}
                {hasPermission('trips-create') && (
                <button className="action-btn action-new" onClick={() => {
                    if (selectedDriverId) handleOpenCreateModal(selectedDriverId);
                    else showToast(t('Dashboard.Msg.SelectDriver'), 'error');
                }} disabled={actionLoading}>
                    {t('Dashboard.Btn.NewTrip')}
                </button>
                )}
                {hasPermission('trips-start') && (
                <button className="action-btn action-start" onClick={handleStartTrip}
                    disabled={actionLoading || !selectedRow?.trip || selectedRow?.trip?.status !== 'Scheduled' || !selectedRow?.trip?.departedAt}>
                    {t('Dashboard.Btn.Start')}
                </button>
                )}
                {hasPermission('trips-depart') && (
                <button className="action-btn action-depart" onClick={handleDepart}
                    disabled={actionLoading || !selectedRow?.trip || selectedRow?.trip?.status !== 'Scheduled' || !!selectedRow?.trip?.departedAt}>
                    {t('Dashboard.Btn.Depart')}
                </button>
                )}
                {hasPermission('trips-close') && (
                <button className="action-btn action-close" onClick={handleOpenCloseModal}
                    disabled={actionLoading || !selectedRow?.trip || selectedRow?.trip?.status !== 'Ongoing'}>
                    {t('Dashboard.Btn.CloseTrip')}
                </button>
                )}
                {hasPermission('trips-cancel') && (
                <button className="action-btn action-cancel" onClick={handleCancelTrip}
                    disabled={actionLoading || !selectedRow?.trip}>
                    {t('Dashboard.Btn.CancelTrip')}
                </button>
                )}
            </div>
            </>}

            {/* Close Trip Modal */}
            {closeModalOpen && closingTrip && (() => {
                const totals = getCloseTotals();
                const cust = closingTrip.customer || customers.find(c => c.id === closingTrip.customerId);
                const drv = closingTrip.driver || drivers.find(d => d.id === closingTrip.driverId);
                const car = closingTrip.car || cars.find(c => c.id === closingTrip.carId);
                return (
                <div className="modal-overlay" onClick={() => setCloseModalOpen(false)}>
                    <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '560px' }}>
                        <h2 style={{ textAlign: 'center', marginBottom: '0.8rem', color: 'var(--success-light)' }}>
                            {t('Dashboard.Modal.Title')}
                        </h2>

                        {/* Trip Info Grid */}
                        <div style={{
                            background: 'var(--gray-50)', borderRadius: '10px', padding: '0.8rem',
                            marginBottom: '0.8rem', border: '1px solid var(--gray-200)'
                        }}>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                                <div><strong>{t('Dashboard.Col.Driver')}:</strong> {drv?.name}</div>
                                <div><strong>{t('CreateTrip.Customer')}:</strong> {cust?.name}</div>
                                <div><strong>{t('Dashboard.Col.Phone')}:</strong> <span dir="ltr">{cust?.phone || '--'}</span></div>
                                <div><strong>{t('Dashboard.Modal.WalletBalance')}:</strong> <BalanceText value={cust?.walletBalance} /></div>
                                <div><strong>{t('CreateTrip.Car')}:</strong> {car ? `${car.make} ${car.model}` : '--'}</div>
                                <div><strong>{t('Dashboard.Col.Location')}:</strong> {closingTrip.pickupLocation || '--'}</div>
                            </div>
                        </div>

                        {/* Times & Duration */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '0.5rem', marginBottom: '0.8rem' }}>
                            <div style={{ background: 'var(--primary-bg)', borderRadius: '8px', padding: '0.5rem', textAlign: 'center', border: '1px solid var(--primary-border)' }}>
                                <div style={{ fontSize: '0.8rem', color: 'var(--primary-dark)' }}>{t('Dashboard.Modal.StartTime')}</div>
                                <div style={{ fontWeight: '700', fontSize: '1.05rem' }}>{formatTime(closeTimes.startTime ? `${closeTimes.startTime}:00+03:00` : closingTrip.startTime)}</div>
                            </div>
                            <div style={{ background: 'var(--info-bg)', borderRadius: '8px', padding: '0.5rem', textAlign: 'center', border: '1px solid var(--info-border)' }}>
                                <div style={{ fontSize: '0.8rem', color: 'var(--primary-dark)' }}>{t('Dashboard.Col.Departure')}</div>
                                <div style={{ fontWeight: '700', fontSize: '1.05rem' }}>{closeTimes.departedAt ? formatTime(`${closeTimes.departedAt}:00+03:00`) : '—'}</div>
                            </div>
                            <div style={{ background: 'var(--warning-bg)', borderRadius: '8px', padding: '0.5rem', textAlign: 'center', border: '1px solid var(--warning-lighter)' }}>
                                <div style={{ fontSize: '0.8rem', color: 'var(--warning-darker)' }}>{t('Dashboard.Modal.EndTime')}</div>
                                <div style={{ fontWeight: '700', fontSize: '1.05rem' }}>{new Date().toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</div>
                            </div>
                            <div style={{ background: 'var(--purple-bg)', borderRadius: '8px', padding: '0.5rem', textAlign: 'center', border: '1px solid var(--purple-border)' }}>
                                <div style={{ fontSize: '0.8rem', color: 'var(--purple-dark)' }}>{t('Dashboard.Modal.Duration')}</div>
                                <div style={{ fontWeight: '700', fontSize: '1.05rem' }}>{totals.hours}:{String(totals.minutes).padStart(2, '0')}</div>
                            </div>
                        </div>

                        {/* Admins may correct the trip's times before closing it; the price follows the start time */}
                        {isAdmin() && (
                            <div className="trip-times-edit">
                                <div className="trip-times-title">تعديل أوقات المشوار (للمدير فقط)</div>
                                <div className="trip-times-grid">
                                    {TIME_FIELDS.map(([key, label]) => (
                                        <label key={key}>
                                            <span>{label}</span>
                                            <input type="datetime-local" className="form-control" value={closeTimes[key] || ''}
                                                onChange={e => setCloseTimes(prev => ({ ...prev, [key]: e.target.value }))} />
                                        </label>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className="form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                            {/* Rate */}
                            {closingTrip.pricingType !== 'Fixed' && (
                            <div className="form-group" style={{ marginBottom: 0 }}>
                                <label className="form-label">{t('CreateTrip.HourlyRate')}</label>
                                <input type="number" className="form-control" value={closeHourlyRate}
                                    onChange={e => setCloseHourlyRate(e.target.value)}
                                    style={{ textAlign: 'center', fontWeight: '700' }} />
                            </div>
                            )}

                            {/* Hours Cost (auto) */}
                            {closingTrip.pricingType !== 'Fixed' && (
                            <div className="form-group" style={{ marginBottom: 0 }}>
                                <label className="form-label">{t('Dashboard.Modal.HoursCost')}</label>
                                <div style={{
                                    padding: '0.5rem', borderRadius: '8px', textAlign: 'center', fontWeight: '700',
                                    background: 'var(--success-bg)', color: 'var(--success-darker)', border: '1px solid var(--success-border)'
                                }}>{totals.hoursCost} {t('Dashboard.Currency')}</div>
                            </div>
                            )}
                        </div>

                        {/* Total */}
                        <div style={{
                            background: 'var(--success-gradient)', borderRadius: '10px', padding: '0.7rem',
                            marginTop: '0.8rem', textAlign: 'center', color: 'white'
                        }}>
                            <div style={{ fontSize: '0.85rem', opacity: 0.9 }}>{t('Dashboard.Modal.TripTotal')}</div>
                            <div style={{ fontSize: '1.6rem', fontWeight: '800' }}>{totals.total} {t('Dashboard.Currency')}</div>
                        </div>

                        {/* Discount & Extra Charges */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem', marginTop: '0.8rem' }}>
                            <div className="form-group" style={{ marginBottom: 0 }}>
                                <label className="form-label">{t('Dashboard.Modal.Discount')}</label>
                                <input type="number" className="form-control" value={closeDiscount}
                                    onChange={e => setCloseDiscount(e.target.value)}
                                    placeholder="0" style={{ textAlign: 'center', fontWeight: '700' }} />
                            </div>
                            <div className="form-group" style={{ marginBottom: 0 }}>
                                <label className="form-label">{t('Dashboard.Modal.ExtraCharge')}</label>
                                <input type="number" className="form-control" value={closeExtra}
                                    onChange={e => setCloseExtra(e.target.value)}
                                    placeholder="0" style={{ textAlign: 'center', fontWeight: '700' }} />
                            </div>
                        </div>

                        {/* Payment Method */}
                        <div className="form-group" style={{ marginTop: '0.8rem', marginBottom: 0 }}>
                            <label className="form-label">{t('Dashboard.Modal.PaymentMethod')}</label>
                            <div style={{ display: 'flex', gap: '0.4rem' }}>
                                {['Cash', 'Wallet', 'Transfer'].map(method => (
                                    <button key={method} type="button"
                                        onClick={() => {
                                            setClosePaymentMethod(method);
                                            if (method === 'Wallet') {
                                                const walletBal = cust?.walletBalance ?? 0;
                                                const credit = walletBal < 0 ? Math.abs(walletBal) : 0;
                                                const autoPayFromWallet = Math.min(credit, totals.total);
                                                setClosePaidAmount(String(autoPayFromWallet));
                                            }
                                        }}
                                        style={{
                                            flex: 1, padding: '8px', borderRadius: '8px', fontWeight: '700', cursor: 'pointer', fontFamily: 'inherit', fontSize: '0.9rem',
                                            background: closePaymentMethod === method ? 'var(--success-light)' : 'white',
                                            color: closePaymentMethod === method ? 'white' : 'var(--text-body)',
                                            border: `2px solid ${closePaymentMethod === method ? 'var(--success-light)' : 'var(--gray-200)'}`
                                        }}>
                                        {t(`Dashboard.Modal.${method}`)}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Wallet Info when Wallet is selected */}
                        {closePaymentMethod === 'Wallet' && (() => {
                            const walletBal = cust?.walletBalance ?? 0;
                            const credit = walletBal < 0 ? Math.abs(walletBal) : 0;
                            const deductFromWallet = Math.min(credit, totals.total);
                            const walletRemaining = credit - deductFromWallet;
                            return (
                                <div style={{
                                    marginTop: '0.6rem', padding: '0.7rem', borderRadius: '10px',
                                    background: 'linear-gradient(135deg, var(--primary-bg), var(--primary-bg-hover))', border: '1px solid var(--primary-border)'
                                }}>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.4rem', textAlign: 'center' }}>
                                        <div>
                                            <div style={{ fontSize: '0.75rem', color: 'var(--primary-light)', fontWeight: '600' }}>{t('Dashboard.Modal.WalletCredit')}</div>
                                            <div style={{ fontSize: '1.1rem', fontWeight: '800', color: credit > 0 ? 'var(--success-color)' : 'var(--danger-color)' }}>{credit} {t('Dashboard.Currency')}</div>
                                        </div>
                                        <div>
                                            <div style={{ fontSize: '0.75rem', color: 'var(--primary-light)', fontWeight: '600' }}>{t('Dashboard.Modal.WalletDeduct')}</div>
                                            <div style={{ fontSize: '1.1rem', fontWeight: '800', color: 'var(--danger-color)' }}>-{deductFromWallet} {t('Dashboard.Currency')}</div>
                                        </div>
                                        <div>
                                            <div style={{ fontSize: '0.75rem', color: 'var(--primary-light)', fontWeight: '600' }}>{t('Dashboard.Modal.WalletAfter')}</div>
                                            <div style={{ fontSize: '1.1rem', fontWeight: '800', color: 'var(--primary-color)' }}>{walletRemaining} {t('Dashboard.Currency')}</div>
                                        </div>
                                    </div>
                                    {credit < totals.total && (
                                        <div style={{ marginTop: '0.4rem', fontSize: '0.8rem', color: 'var(--danger-color)', textAlign: 'center', fontWeight: '600' }}>
                                            {t('Dashboard.Modal.WalletNotEnough')}
                                        </div>
                                    )}
                                </div>
                            );
                        })()}

                        {/* Paid Amount & Remaining */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem', marginTop: '0.8rem' }}>
                            <div className="form-group" style={{ marginBottom: 0 }}>
                                <label className="form-label" style={{ color: closePaidAmount === '' ? 'var(--danger-light)' : 'inherit' }}>{t('Dashboard.Modal.PaidAmount')} *</label>
                                <input type="number" className="form-control" value={closePaidAmount}
                                    onChange={e => setClosePaidAmount(e.target.value)}
                                    placeholder="0"
                                    min="0"
                                    style={{ textAlign: 'center', fontWeight: '700', borderColor: closePaidAmount === '' ? 'var(--danger-light)' : undefined }} />
                            </div>
                            <div className="form-group" style={{ marginBottom: 0 }}>
                                <label className="form-label">{t('Dashboard.Modal.RemainingDebt')}</label>
                                {(() => {
                                    const paid = closePaidAmount !== '' ? parseFloat(closePaidAmount) || 0 : 0;
                                    const rem = totals.total - paid;
                                    return (
                                        <div style={{
                                            padding: '0.5rem', borderRadius: '8px', textAlign: 'center', fontWeight: '700',
                                            background: rem > 0 ? 'var(--danger-bg)' : 'var(--success-bg)',
                                            color: rem > 0 ? 'var(--danger-darker)' : 'var(--success-darker)',
                                            border: `1px solid ${rem > 0 ? 'var(--danger-border)' : 'var(--success-border)'}`
                                        }}>
                                            {rem > 0 ? `${rem} ${t('Dashboard.Currency')}` : rem < 0 ? `سداد ${Math.abs(rem)} ${t('Dashboard.Currency')}` : `0 ${t('Dashboard.Currency')}`}
                                        </div>
                                    );
                                })()}
                            </div>
                        </div>


                        {/* Notes */}
                        <div className="form-group" style={{ marginTop: '0.6rem', marginBottom: 0 }}>
                            <label className="form-label">{t('Dashboard.Modal.Notes')}</label>
                            <input type="text" className="form-control" value={closeNotes}
                                onChange={e => setCloseNotes(e.target.value)}
                                placeholder={t('Dashboard.Modal.NotesPlaceholder')} />
                        </div>

                        {/* Collecting an old debt: only for a customer who has one */}
                        {(cust?.walletBalance || 0) > 0 && (
                        <div style={{ marginTop: '0.8rem', padding: '0.7rem', borderRadius: '10px', background: 'linear-gradient(135deg, rgba(239,68,68,0.05), rgba(239,68,68,0.02))', border: '1px solid var(--danger-lighter)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                                <span style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--danger-darker)' }}>💰 تحصيل مديونية</span>
                                <span style={{ fontSize: '0.8rem', fontWeight: '600', color: 'var(--danger-light)', background: 'var(--danger-bg)', padding: '2px 8px', borderRadius: '6px' }}>
                                    المديونية: {(cust?.walletBalance || 0).toLocaleString('en-US')} {t('Dashboard.Currency')}
                                </span>
                            </div>
                            <input type="number" step="0.01" className="form-control"
                                value={closeCollectionAmount}
                                onChange={e => setCloseCollectionAmount(e.target.value)}
                                placeholder="0"
                                style={{ textAlign: 'center', fontWeight: '700', fontSize: '1.1rem' }}
                            />
                        </div>
                        )}

                        {/* SMS Toggle */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '0.8rem 0 0', padding: '0.6rem 0.8rem', background: smsEnabled ? 'var(--primary-shadow)' : 'var(--gray-50)', borderRadius: '8px', border: `1px solid ${smsEnabled ? 'var(--primary-color)' : 'var(--gray-200)'}`, cursor: 'pointer', userSelect: 'none' }} onClick={toggleSms}>
                            <div style={{
                                width: '20px', height: '20px', borderRadius: '5px',
                                border: `2px solid ${smsEnabled ? 'var(--primary-color)' : 'var(--gray-300)'}`,
                                background: smsEnabled ? 'var(--primary-color)' : 'white',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                transition: 'all 0.2s ease', flexShrink: 0
                            }}>
                                {smsEnabled && <span style={{ color: 'white', fontSize: '0.75rem', fontWeight: '700' }}>✓</span>}
                            </div>
                            <span style={{ fontSize: '0.85rem', fontWeight: '600', color: smsEnabled ? 'var(--primary-color)' : 'var(--gray-500)' }}>
                                {smsEnabled ? '📩' : '🔕'} {t('Dashboard.SmsToggle')}
                            </span>
                        </div>

                        {/* Buttons */}
                        <div style={{ display: 'flex', gap: '0.6rem', marginTop: '1rem' }}>
                            <button onClick={handleCloseTrip} disabled={actionLoading}
                                style={{
                                    flex: 2, padding: '10px', borderRadius: '10px', fontWeight: '800', fontSize: '0.95rem',
                                    background: 'var(--success-gradient)', color: 'white',
                                    border: 'none', cursor: 'pointer', fontFamily: 'inherit',
                                    boxShadow: '0 4px 12px rgba(16, 185, 129, 0.3)'
                                }}>
                                {actionLoading ? '...' : t('Dashboard.Modal.Confirm')}
                            </button>
                            <button onClick={() => setCloseModalOpen(false)}
                                style={{
                                    flex: 1, padding: '10px', borderRadius: '10px', fontWeight: '700', fontSize: '0.95rem',
                                    background: 'transparent', color: 'var(--danger-light)', border: '2px solid var(--danger-light)',
                                    cursor: 'pointer', fontFamily: 'inherit'
                                }}>
                                {t('Common.Cancel')}
                            </button>
                        </div>
                    </div>
                </div>
                );
            })()}
            {/* Create Trip Modal */}
            {createModalOpen && (
                <div className="modal-overlay" onClick={() => setCreateModalOpen(false)}>
                    <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '600px' }}>
                        <h2 style={{ textAlign: 'center', marginBottom: '1.5rem', color: 'var(--primary-color)' }}>
                            {t('Dashboard.Btn.NewTrip')}
                        </h2>

                        {/* Driver Info */}
                        <div style={{
                            background: 'linear-gradient(135deg, var(--primary-bg), var(--primary-bg-hover))',
                            borderRadius: '10px', padding: '0.6rem', marginBottom: '0.8rem',
                            border: '1px solid var(--primary-border)', textAlign: 'center', fontSize: '0.95rem'
                        }}>
                            <strong>{t('Dashboard.Col.Driver')}: </strong>
                            <span style={{ fontWeight: '700' }}>{drivers.find(d => d.id === selectedDriverId)?.name}</span>
                        </div>

                        <div className="form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                            {/* Phone */}
                            <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                                <label className="form-label">{t('Dashboard.Col.Phone')}</label>
                                <input type="tel" className="form-control" dir="ltr"
                                    value={newPhone}
                                    onChange={e => handlePhoneSearch(e.target.value)}
                                    placeholder="05XXXXXXXX"
                                    style={{ textAlign: 'center', fontWeight: '700', letterSpacing: '1px' }} />
                            </div>

                            {/* Customer name - auto or input */}
                            {foundCustomer && (
                                <div className="form-group" style={{ marginBottom: 0 }}>
                                    <label className="form-label">{t('CreateTrip.Customer')}</label>
                                    <div style={{
                                        padding: '8px', borderRadius: '8px', fontWeight: '700',
                                        background: 'var(--success-bg)', color: 'var(--success-darker)', border: '1px solid var(--success-border)', textAlign: 'center'
                                    }}>
                                        {foundCustomer.name}
                                    </div>
                                </div>
                            )}

                            {foundCustomer === false && (
                                <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                                    <label className="form-label" style={{ color: 'var(--warning-light)', fontWeight: '700' }}>
                                        {t('Dashboard.Modal.NewCustomer')}
                                    </label>
                                    <input type="text" className="form-control" value={newCustomerName}
                                        onChange={e => setNewCustomerName(e.target.value)}
                                        placeholder={t('Dashboard.Modal.EnterName')}
                                        style={{ fontWeight: '600', borderColor: 'var(--warning-light)' }} />
                                </div>
                            )}

                            {/* Wallet Balance */}
                            {foundCustomer && (
                                <div className="form-group" style={{ marginBottom: 0 }}>
                                    <label className="form-label">{t('Dashboard.Modal.WalletBalance')}</label>
                                    <div style={{
                                        padding: '8px', borderRadius: '8px', fontWeight: '700', textAlign: 'center',
                                        background: (foundCustomer.walletBalance || 0) > 0 ? 'var(--danger-bg)' : 'var(--gray-100)',
                                        border: `1px solid ${(foundCustomer.walletBalance || 0) > 0 ? 'var(--danger-border)' : 'var(--gray-200)'}`
                                    }}>
                                        <BalanceText value={foundCustomer.walletBalance} />
                                    </div>
                                </div>
                            )}

                            {/* Car */}
                            <div className="form-group">
                                <label className="form-label">{t('CreateTrip.Car')}</label>
                                <PremiumSelect
                                    options={cars.map(c => ({value: c.id, label: `${c.make} ${c.model} - ${c.plateNumber}`}))}
                                    value={newCarId}
                                    onChange={setNewCarId}
                                    placeholder={t('CreateTrip.SelectCar')}
                                />
                            </div>

                            {/* Pricing Type */}
                            <div className="form-group">
                                <label className="form-label">{t('CreateTrip.PricingType')}</label>
                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                    <button type="button" onClick={() => setNewPricingType('Hourly')}
                                        style={{
                                            flex: 1, padding: '8px', borderRadius: '8px', fontWeight: '700', cursor: 'pointer', fontFamily: 'inherit',
                                            background: newPricingType === 'Hourly' ? 'var(--primary-color)' : 'white',
                                            color: newPricingType === 'Hourly' ? 'white' : 'var(--text-body)',
                                            border: `2px solid ${newPricingType === 'Hourly' ? 'var(--primary-color)' : 'var(--gray-200)'}`
                                        }}>{t('CreateTrip.Hourly')}</button>
                                    <button type="button" onClick={() => setNewPricingType('Fixed')}
                                        style={{
                                            flex: 1, padding: '8px', borderRadius: '8px', fontWeight: '700', cursor: 'pointer', fontFamily: 'inherit',
                                            background: newPricingType === 'Fixed' ? 'var(--primary-color)' : 'white',
                                            color: newPricingType === 'Fixed' ? 'white' : 'var(--text-body)',
                                            border: `2px solid ${newPricingType === 'Fixed' ? 'var(--primary-color)' : 'var(--gray-200)'}`
                                        }}>{t('CreateTrip.Fixed')}</button>
                                </div>
                            </div>

                            {/* Rate */}
                            <div className="form-group">
                                <label className="form-label">{newPricingType === 'Hourly' ? t('CreateTrip.HourlyRate') : t('CreateTrip.FixedPrice')}</label>
                                <input type="number" step="0.01" className="form-control"
                                    value={newPricingType === 'Hourly' ? newHourlyRate : newFixedPrice}
                                    onChange={e => newPricingType === 'Hourly' ? setNewHourlyRate(e.target.value) : setNewFixedPrice(e.target.value)}
                                    placeholder="50" style={{ textAlign: 'center', fontWeight: '700' }} />
                            </div>

                            {/* Pickup */}
                            <div className="form-group">
                                <label className="form-label">{t('CreateTrip.Pickup')}</label>
                                <input type="text" className="form-control" value={newPickup}
                                    onChange={e => setNewPickup(e.target.value)} placeholder={t('CreateTrip.PickupPh')} />
                            </div>

                            {/* Dropoff */}
                            <div className="form-group">
                                <label className="form-label">{t('CreateTrip.Dropoff')}</label>
                                <input type="text" className="form-control" value={newDropoff}
                                    onChange={e => setNewDropoff(e.target.value)} placeholder={t('CreateTrip.DropoffPh')} />
                            </div>
                        </div>

                        {/* SMS Toggle */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '0.8rem 0 0', padding: '0.6rem 0.8rem', background: smsEnabled ? 'var(--primary-shadow)' : 'var(--gray-50)', borderRadius: '8px', border: `1px solid ${smsEnabled ? 'var(--primary-color)' : 'var(--gray-200)'}`, cursor: 'pointer', userSelect: 'none' }} onClick={toggleSms}>
                            <div style={{
                                width: '20px', height: '20px', borderRadius: '5px',
                                border: `2px solid ${smsEnabled ? 'var(--primary-color)' : 'var(--gray-300)'}`,
                                background: smsEnabled ? 'var(--primary-color)' : 'white',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                transition: 'all 0.2s ease', flexShrink: 0
                            }}>
                                {smsEnabled && <span style={{ color: 'white', fontSize: '0.75rem', fontWeight: '700' }}>✓</span>}
                            </div>
                            <span style={{ fontSize: '0.85rem', fontWeight: '600', color: smsEnabled ? 'var(--primary-color)' : 'var(--gray-500)' }}>
                                {smsEnabled ? '📩' : '🔕'} {t('Dashboard.SmsToggle')}
                            </span>
                        </div>

                        {/* Buttons */}
                        <div style={{ display: 'flex', gap: '0.6rem', marginTop: '1rem' }}>
                            <button onClick={handleCreateTrip} disabled={actionLoading}
                                style={{
                                    flex: 2, padding: '10px', borderRadius: '10px', fontWeight: '800', fontSize: '0.95rem',
                                    background: 'var(--primary-gradient)', color: 'white',
                                    border: 'none', cursor: 'pointer', fontFamily: 'inherit',
                                    boxShadow: '0 4px 12px rgba(66, 153, 225, 0.3)'
                                }}>
                                {actionLoading ? '...' : t('CreateTrip.SaveBtn')}
                            </button>
                            <button onClick={() => setCreateModalOpen(false)}
                                style={{
                                    flex: 1, padding: '10px', borderRadius: '10px', fontWeight: '700', fontSize: '0.95rem',
                                    background: 'transparent', color: 'var(--danger-light)', border: '2px solid var(--danger-light)',
                                    cursor: 'pointer', fontFamily: 'inherit'
                                }}>
                                {t('Common.Cancel')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Dashboard;
