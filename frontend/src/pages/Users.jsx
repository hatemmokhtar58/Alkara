import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../api';
import PremiumSelect from '../components/PremiumSelect';

import { useToast } from '../context/ToastContext';

const Users = () => {
    const { t } = useTranslation();
    const { showToast } = useToast();
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    
    // Create/Edit states
    const [modalOpen, setModalOpen] = useState(false);
    const [editingUser, setEditingUser] = useState(null);
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [role, setRole] = useState('Employee');
    const [userPerms, setUserPerms] = useState([]);

    // One permission per page and per button on it (the keys the API checks).
    // Deleting a driver, a customer or a car is for admins only, so it is not listed.
    const permissionGroups = [
        { title: 'المشاوير', keys: ['trips', 'trips-create', 'trips-depart', 'trips-start', 'trips-close', 'trips-cancel', 'trips-edit'] },
        { title: 'السائقين', keys: ['drivers', 'drivers-add', 'drivers-edit'] },
        { title: 'العملاء', keys: ['customers', 'customers-add', 'customers-edit'] },
        { title: 'السيارات', keys: ['cars', 'cars-add', 'cars-edit'] },
        { title: 'المصروفات', keys: ['expenses', 'expenses-add'] },
        { title: 'محفظة العملاء', keys: ['wallet', 'wallet-deposit', 'account-statement'] },
        { title: 'التقارير', keys: ['cashbox', 'statement', 'profit', 'earnings'] },
        { title: 'الرواتب', keys: ['salaries', 'salaries-edit', 'salaries-pay'] },
        { title: 'أخرى', keys: ['corrections'] },
    ];
    const toggleGroup = (keys) => {
        const allOn = keys.every(k => userPerms.includes(k));
        setUserPerms(allOn ? userPerms.filter(p => !keys.includes(p)) : [...new Set([...userPerms, ...keys])]);
    };
    const allPermissions = permissionGroups.flatMap(g => g.keys);

    useEffect(() => {
        fetchUsers();
    }, []);

    const fetchUsers = async () => {
        try {
            const res = await api.get('/Users');
            setUsers(res.data);
            setLoading(false);
        } catch (err) {
            console.error(err);
            setLoading(false);
        }
    };

    const handleOpenModal = (u = null) => {
        if (u) {
            setEditingUser(u);
            setUsername(u.username || u.Username);
            setRole(u.role || u.Role || 'Employee');
            const p = u.permissions || u.Permissions || '';
            setUserPerms(p ? p.split(',') : []);
            setPassword('');
        } else {
            setEditingUser(null);
            setUsername('');
            setPassword('');
            setRole('Employee');
            setUserPerms([]); // nothing until the admin ticks it
        }
        setModalOpen(true);
    };

    const togglePermission = (perm) => {
        if (userPerms.includes(perm)) {
            setUserPerms(userPerms.filter(p => p !== perm));
        } else {
            setUserPerms([...userPerms, perm]);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const payload = {
            username,
            password: password || null,
            role,
            permissions: userPerms.join(',')
        };

        try {
            if (editingUser) {
                await api.put(`/Users/${editingUser.id}`, payload);
            } else {
                await api.post('/Users', payload);
            }
            showToast(t('Common.Success'), 'success');
            setModalOpen(false);
            fetchUsers();
        } catch (err) {
            console.error(err);
        }
    };

    const handleDelete = async (id) => {
        if (window.confirm(t('Drivers.DeleteConfirm'))) {
            try {
                await api.delete(`/Users/${id}`);
                showToast(t('Common.Success'), 'success');
                fetchUsers();
            } catch (err) {
                console.error(err);
            }
        }
    };


    if (loading) return <div className="loader-container"><div className="loader"></div></div>;

    return (
        <div style={{animation: 'fadeIn 0.5s ease-out'}}>
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem'}}>
                <h1 className="page-title">{t('Users.Title')}</h1>
                <button className="btn btn-primary" onClick={() => handleOpenModal()}>{t('Users.AddBtn')}</button>
            </div>

            <div className="card" style={{padding: 0, overflow: 'hidden'}}>
                <div className="table-responsive">
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>#</th>
                                <th>{t('Users.Username')}</th>
                                <th>{t('Users.Role')}</th>
                                <th>{t('Users.Permissions')}</th>
                                <th>{t('Common.Actions')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {users.map((u) => (
                                <tr key={u.id}>
                                    <td>{u.id}</td>
                                    <td style={{fontWeight: 'bold'}}>{u.username}</td>
                                    <td>
                                        <span className={`badge ${u.role === 'Admin' ? 'badge-ongoing' : 'badge-completed'}`}>
                                            {u.role === 'Admin' ? 'مدير' : 'موظف'}
                                        </span>
                                    </td>
                                    <td>
                                        <div style={{display: 'flex', gap: '5px', flexWrap: 'wrap'}}>
                                            {u.role === 'Admin' ? <span style={{fontSize: '0.75rem'}}>كل الصلاحيات</span> : u.permissions && u.permissions.split(',').map(p => (
                                                <span key={p} style={{fontSize: '0.625rem', padding: '2px 6px', background: 'var(--gray-100)', borderRadius: '4px', border: '1px solid var(--gray-200)'}}>
                                                    {t(`Users.Keys.${p}`)}
                                                </span>
                                            ))}
                                        </div>
                                    </td>
                                    <td>
                                        <div style={{display: 'flex', gap: '5px'}}>
                                            <button className="btn btn-secondary" style={{padding: '5px 8px', fontSize: '0.688rem', background: 'var(--gray-200)', color: 'var(--gray-600)'}} onClick={() => handleOpenModal(u)}>{t('Common.Edit')}</button>
                                            <button className="btn btn-danger" style={{padding: '5px 8px', fontSize: '0.688rem'}} onClick={() => handleDelete(u.id)}>{t('Common.Delete')}</button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            {modalOpen && (
                <div className="modal-overlay">
                    <div className="modal-content" style={{maxWidth: '720px'}}>
                        <h2 style={{marginBottom:'1.5rem', color:'var(--primary-color)'}}>{editingUser ? t('Users.EditPermissions') : t('Users.AddBtn')}</h2>
                        <form onSubmit={handleSubmit}>
                            <div className="form-group">
                                <label className="form-label">{t('Users.Username')}</label>
                                <input className="form-control" value={username} onChange={e => setUsername(e.target.value)} required />
                            </div>
                            
                            <div className="form-group">
                                <label className="form-label">
                                    {editingUser ? 'كلمة مرور جديدة (اتركها فارغة لعدم التغيير)' : t('Users.Password')}
                                </label>
                                <input className="form-control" type="password" value={password} onChange={e => setPassword(e.target.value)} required={!editingUser} autoComplete="new-password" />
                                <small style={{ color: 'var(--text-muted)' }}>سيغيّرها المستخدم بنفسه عند أول دخول.</small>
                            </div>

                            <div className="form-group">
                                <label className="form-label">{t('Users.Role')}</label>
                                <PremiumSelect 
                                    options={[
                                        { value: 'Admin', label: 'مدير' },
                                        { value: 'Employee', label: 'موظف' }
                                    ]}
                                    value={role}
                                    onChange={setRole}
                                />
                            </div>

                            {role !== 'Admin' && (
                            <div className="form-group">
                                <label className="form-label" style={{display: 'block', marginBottom: '10px'}}>{t('Users.Permissions')}</label>
                                <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
                                    <button type="button" className="btn" onClick={() => setUserPerms(allPermissions)}>تحديد الكل</button>
                                    <button type="button" className="btn" onClick={() => setUserPerms([])}>إلغاء الكل</button>
                                </div>
                                {permissionGroups.map(group => (
                                    <div key={group.title} className="perm-group">
                                        <div className="perm-group-title">
                                            <span>{group.title}</span>
                                            {group.keys.length > 1 && (
                                                <button type="button" className="perm-group-all" onClick={() => toggleGroup(group.keys)}>
                                                    {group.keys.every(k => userPerms.includes(k)) ? 'إلغاء الكل' : 'تحديد الكل'}
                                                </button>
                                            )}
                                        </div>
                                        <div className="perm-grid">
                                            {group.keys.map(key => (
                                                <label key={key} className={`perm-option ${userPerms.includes(key) ? 'checked' : ''}`}>
                                                    <input type="checkbox" checked={userPerms.includes(key)} onChange={() => togglePermission(key)} />
                                                    <span>{t(`Users.Keys.${key}`)}</span>
                                                </label>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                            )}

                            <div style={{display:'flex', gap:'10px', justifyContent:'flex-end', marginTop:'2rem'}}>
                                <button type="button" className="btn" onClick={() => setModalOpen(false)}>{t('Common.Close')}</button>
                                <button type="submit" className="btn btn-primary">{t('Common.Save')}</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Users;
