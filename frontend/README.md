# BankCore Frontend

**Enterprise Banking & Transaction Management System**

Web operations and administration console built with React, Vite, Tailwind CSS, Recharts, Lucide React, React Router, Axios, and React Hook Form.

## Setup & Commands (PowerShell)

Ensure `VITE_API_BASE_URL=http://localhost:8080` is configured in `.env`.

```powershell
npm.cmd install
npm.cmd run dev
npm.cmd run test
npm.cmd run lint
npm.cmd run build
```

## Security & Evaluation Notice

Authentication, signup/login pages, and role-based authorization are intentionally **not implemented**. Opening the application navigates directly to the main Dashboard (`/`) with full access to Customer, Account, Deposit, Withdrawal, Transfer, Reports, and Admin Operations modules. This application is intended for **controlled local evaluation, not public production deployment**.
