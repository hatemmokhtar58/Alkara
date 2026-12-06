// The logged-in user as saved at login (role and comma separated permissions).
const readUser = () => {
  try { return JSON.parse(localStorage.getItem('user') || '{}') || {}; } catch { return {}; }
};

// Admins have every permission.
export const hasPermission = (key) => {
  const user = readUser();
  return user.role === 'Admin' || (user.permissions || '').split(',').includes(key);
};

export const canCorrect = () => hasPermission('corrections');
// Deleting a driver, a customer or a car is for admins only
export const canDelete = () => readUser().role === 'Admin';

// Pages that show money. Amounts on other pages (a trip's total, a driver's income) are shown only to users who have one of them.
const MONEY_PAGES = ['wallet', 'account-statement', 'cashbox', 'statement', 'profit', 'earnings', 'salaries'];
export const canSeeMoney = () => MONEY_PAGES.some(hasPermission);
