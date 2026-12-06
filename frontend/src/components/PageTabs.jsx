import { NavLink } from 'react-router-dom';
import { hasPermission } from '../utils/permissions';

// A tab with `perm` shows only to users who have that permission.
// Switch between closely related pages (daily / monthly / yearly, add / log) without going back to the menu.
export default function PageTabs({ tabs }) {
    return (
        <div className="page-tabs no-print">
            {tabs.filter(tab => !tab.perm || hasPermission(tab.perm)).map(tab => (
                <NavLink key={tab.path} to={tab.path} end className={({ isActive }) => `page-tab ${isActive ? 'active' : ''}`}>
                    {tab.label}
                </NavLink>
            ))}
        </div>
    );
}
