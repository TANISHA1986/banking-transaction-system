import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  BarChart3,
  Clock,
  CreditCard,
  LayoutDashboard,
  ListOrdered,
  Settings,
  ShieldCheck,
  UserCircle2,
  Users,
} from 'lucide-react';

export const NAVIGATION_GROUPS = [
  {
    groupLabel: 'Administration',
    items: [
      {
        label: 'Admin Dashboard',
        path: '/admin',
        icon: ShieldCheck,
        description: 'Centralized BankCore oversight, administration & telemetry console',
      },
      {
        label: 'Customer Management',
        path: '/customers',
        icon: Users,
        description: 'Customer registry, onboarding, profile edits & linked accounts',
      },
      {
        label: 'Account Management',
        path: '/accounts',
        icon: CreditCard,
        description: 'Open accounts, inspect balances & manage account statuses',
      },
      {
        label: 'Transaction Management',
        path: '/transactions',
        icon: ListOrdered,
        description: 'Searchable ledger, batch execution & audit trail drawer',
      },
      {
        label: 'Failed Transactions',
        path: '/failed-transactions',
        icon: AlertTriangle,
        description: 'Rejected & failed transaction forensics across threads',
      },
      {
        label: 'Reports & Analytics',
        path: '/reports',
        icon: BarChart3,
        description: 'Five PostgreSQL analytical SQL reports & CSV export',
      },
      {
        label: 'System Monitoring',
        path: '/system-monitoring',
        icon: Activity,
        description: 'Worker pool & HikariCP database connection telemetry',
      },
      {
        label: 'Settings',
        path: '/settings',
        icon: Settings,
        description: 'API connectivity diagnostics & display preferences',
      },
    ],
  },
  {
    groupLabel: 'Operations & Payments',
    items: [
      {
        label: 'Executive Dashboard',
        path: '/dashboard',
        icon: LayoutDashboard,
        description: 'Real-time transaction throughput & liquidity overview',
      },
      {
        label: 'Deposits',
        path: '/deposits',
        icon: ArrowDownToLine,
        description: 'Credit deposits into active customer accounts',
      },
      {
        label: 'Withdrawals',
        path: '/withdrawals',
        icon: ArrowUpFromLine,
        description: 'Debit withdrawals with pessimistic balance locking',
      },
      {
        label: 'Fund Transfers',
        path: '/transfers',
        icon: ArrowLeftRight,
        description: 'Deadlock-safe atomic account transfers',
      },
      {
        label: 'Transaction History',
        path: '/transaction-history',
        icon: Clock,
        description: 'Account & customer statement timelines',
      },
    ],
  },
];

export const CUSTOMER_NAVIGATION_GROUPS = [
  {
    groupLabel: 'Customer Banking',
    items: [
      {
        label: 'Customer Dashboard',
        path: '/customer/dashboard',
        icon: LayoutDashboard,
        description: 'Personal account summary, balances & recent ledger activity',
      },
      {
        label: 'My Accounts',
        path: '/customer/accounts',
        icon: CreditCard,
        description: 'Inspect your active accounts, balances & open new accounts',
      },
      {
        label: 'Payments & Transfers',
        path: '/customer/payments',
        icon: ArrowLeftRight,
        description: 'Self-service deposits, withdrawals & transfers from your accounts',
      },
      {
        label: 'Transaction History',
        path: '/customer/transactions',
        icon: Clock,
        description: 'Searchable statement history across your linked accounts',
      },
      {
        label: 'My Profile',
        path: '/customer/profile',
        icon: UserCircle2,
        description: 'Manage your BankCore customer contact details & session security',
      },
    ],
  },
];

export function getNavigationGroupsForRole(role) {
  if (role === 'CUSTOMER') {
    return CUSTOMER_NAVIGATION_GROUPS;
  }
  if (role === 'ADMIN' || role === 'OPERATOR') {
    return NAVIGATION_GROUPS;
  }
  return [];
}

export const ALL_NAV_ITEMS = [...NAVIGATION_GROUPS, ...CUSTOMER_NAVIGATION_GROUPS].flatMap(
  (group) => group.items
);
