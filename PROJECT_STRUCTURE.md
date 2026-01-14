# AutoSign Project Structure

## 📁 Directory Organization

```
├── src/
│   ├── App.tsx               # Main application component with routing
│   ├── assets/               # Static assets (images, icons)
│   │   └── hero-autosign.jpg # Hero image
│   ├── components/           # Reusable UI components
│   │   ├── Contact.tsx       # Contact form component
│   │   ├── Features.tsx      # Features showcase component
│   │   ├── Hero.tsx          # Hero section component
│   │   ├── Navbar.tsx        # Navigation bar component
│   │   ├── PDFViewer.tsx     # Document preview component
│   │   ├── Pricing.tsx       # Pricing plans component
│   │   ├── ProtectedRoute.tsx # Route protection component
│   │   ├── SignaturePad.tsx  # Signature capture component
│   │   └── ui/               # UI kit components
│   ├── hooks/                # Custom React hooks
│   │   ├── use-mobile.tsx    # Mobile detection hook
│   │   ├── use-toast.ts      # Toast notification hook
│   │   └── useAuth.tsx       # Authentication hook
│   ├── index.css             # Global CSS
│   ├── integrations/         # External service integrations
│   │   └── supabase/         # Supabase client configuration
│   ├── lib/                  # Utility functions
│   │   └── utils.ts          # Helper functions
│   ├── main.tsx              # Application entry point
│   ├── pages/                # Application pages
│   │   ├── AdminDashboard.tsx # Admin dashboard
│   │   ├── Auth.tsx          # Authentication page
│   │   ├── Dashboard.tsx     # User dashboard
│   │   ├── Index.tsx         # Landing page
│   │   ├── NotFound.tsx      # 404 page
│   │   ├── SendDocument.tsx  # Document sending interface
│   │   ├── SigningPage.tsx   # Public signing page
│   │   ├── Templates.tsx     # Templates management
│   │   └── Upload.tsx        # Document upload page
│   └── vite-env.d.ts         # Vite environment declarations
├── supabase/
│   ├── config.toml           # Supabase configuration
│   ├── functions/            # Edge Functions
│   │   ├── complete-signature/ # Process signatures
│   │   ├── generate-audit-trail/ # Create audit trails
│   │   ├── generate-certificate/ # Generate certificates
│   │   ├── get-audit-logs/   # Retrieve audit logs
│   │   ├── legal-timestamp/  # Add legal timestamps
│   │   ├── process-pdf/      # Process PDF documents
│   │   ├── resend-signature-request/ # Resend requests
│   │   ├── send-reminder/    # Send reminders
│   │   ├── send-signature-request/ # Create signature requests
│   │   ├── validate-signature/ # Validate signatures
│   │   └── void-signature-request/ # Cancel requests
│   └── migrations/           # Database migrations
│       ├── 20250923094557_cfc3a060-e2f7-4e67-a516-3c790511cbe2.sql # Initial schema
│       ├── 20250923094618_c226bf2b-9eb5-41e3-8e8d-2402f26106b9.sql # Functions
│       ├── 20251003160246_9efc2a26-c93f-482c-8af9-a91bcec1bc72.sql # Storage setup
│       ├── 20251005005545_ed1aa74c-2a3b-41c6-b44f-bebbdc91b796.sql # User roles and requests
│       ├── 20251005012345_create_notification_settings.sql # Notification settings
│       ├── 20251022000000_create_legal_timestamps.sql # Legal timestamps
│       ├── 20251022010000_create_certificates.sql # Certificates
│       └── 20251022020000_create_subscription_tables.sql # Subscription tables
├── public/                   # Public assets
│   ├── favicon.ico           # Favicon
│   ├── placeholder.svg       # Placeholder image
│   └── robots.txt            # Robots.txt
└── docs/                     # Project documentation (logical location)
```

## 🔗 Key File Relationships

### Core Application Flow
1. **Entry Point**: `src/main.tsx` → renders App component
2. **Routing**: `src/App.tsx` → defines application routes
3. **Authentication**: `src/hooks/useAuth.tsx` → used by ProtectedRoute
4. **Data Access**: `src/integrations/supabase/` → connects to database and storage

### Key Features Implementation
1. **Document Management**: `src/pages/Dashboard.tsx` → `src/components/PDFViewer.tsx`
2. **Signing Workflow**: `src/pages/SendDocument.tsx` → `src/pages/SigningPage.tsx` → `src/components/SignaturePad.tsx`
3. **Backend Integration**: All pages → Supabase integrations → Edge Functions

### Database Relationships
- **users** ↔ **profiles** (one-to-one)
- **profiles** ↔ **documents** (one-to-many)
- **documents** ↔ **signature_requests** (one-to-one)
- **signature_requests** ↔ **signature_recipients** (one-to-many)
- **signature_recipients** ↔ **signatures** (one-to-many)
- **documents** ↔ **certificates** (one-to-one)
- **users** ↔ **subscriptions** (one-to-one)
- **users** ↔ **payment_transactions** (one-to-many)

## 📊 Feature Mapping

| Feature | Implementation Location | Related Database Tables |
|---------|-------------------------|------------------------|
| Authentication | `src/pages/Auth.tsx`, `src/hooks/useAuth.tsx` | `users`, `profiles` |
| Document Upload | `src/pages/Upload.tsx` | `documents`, storage |
| Document Preview | `src/components/PDFViewer.tsx` | `documents`, storage |
| Signature Requests | `src/pages/SendDocument.tsx` | `signature_requests`, `signature_recipients` |
| Public Signing | `src/pages/SigningPage.tsx` | `signature_requests`, `signatures` |
| Templates | `src/pages/Templates.tsx` | `document_templates` |
| Dashboard | `src/pages/Dashboard.tsx` | Multiple tables |
| Security | `src/components/ProtectedRoute.tsx` | `user_roles`, RLS policies |
| Subscriptions | (Database only) | `subscription_plans`, `payment_transactions` |

## 📝 Documentation Structure
- **Versioned Docs**: `IMPLEMENTATION_PLAN_v*.md`, `PROJECT_AUDIT_v*.md`
- **Current Docs**: `IMPLEMENTATION_PLAN.md` (symlink), `PROJECT_AUDIT.md` (symlink)
- **Feature Docs**: `FEATURE_DOCUMENTATION.md`
- **Version Info**: `VERSION.md`
- **Project Structure**: `PROJECT_STRUCTURE.md`
- **Task Tracking**: `TODO.md`

## 🔧 Development Workflow
1. **Development Server**: `bun run dev` → runs on http://localhost:8081
2. **Build**: `bun run build` → compiles to `/dist` directory
3. **Migrations**: Managed in `supabase/migrations/` directory
4. **Edge Functions**: Developed in `supabase/functions/` directory

---

Last Updated: 2025-10-24