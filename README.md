# AutoSign - Complete DocuSign Implementation

## 🌟 Project Overview
AutoSign is a feature-complete electronic signature platform built with modern web technologies. It enables users to securely send, sign, and manage documents online with a user-friendly interface and robust security features.

## 🚀 Getting Started

### Prerequisites
- Bun (package manager)
- Supabase account
- Node.js

### Installation
1. Clone the repository
2. Install dependencies:
   ```bash
   bun install
   ```
3. Configure environment variables in `.env` file
4. Start development server:
   ```bash
   bun run dev
   ```
5. Build for production:
   ```bash
   bun run build
   ```

## 📁 Project Structure

```
├── src/                  # Source code
│   ├── App.tsx           # Main application component
│   ├── components/       # Reusable UI components
│   ├── pages/            # Application pages
│   └── integrations/     # External service integrations
├── supabase/             # Supabase configuration and functions
│   ├── functions/        # Edge Functions
│   └── migrations/       # Database migrations
└── docs/                 # Project documentation
```

## 📚 Documentation

- `CONTEXT.md` - Project context: what this is, tech stack, layout, and where work is tracked
- `AGENTS.md` + `docs/agents/` - Agent skill configuration (issue tracker, triage labels, domain docs)

## 🛠️ Tech Stack
- **Frontend**: React, TypeScript, Vite, Tailwind CSS
- **Backend**: Supabase (PostgreSQL, Edge Functions, Storage)
- **Authentication**: Supabase Auth with JWT
- **Email Service**: Resend
- **Build Tool**: Vite
- **Package Manager**: Bun

## ✅ Core Features
- **Document Management**: Upload, preview, and manage documents
- **Electronic Signatures**: Draw, type, or upload signatures
- **Signature Requests**: Send documents to multiple recipients
- **Role Assignment**: Assign signer, approver, or CC roles
- **Templates**: Create and use reusable document templates
- **Document Watermarking**: Per-request watermarked copies; shared originals stay untouched
- **Password Strength Meter**: Live signup feedback derived from the same policy that gates the form (ADR-0001)
- **Audit Trails**: Complete history of all document activities
- **Legal Compliance**: Timestamping and certificate generation
- **User Management**: Role-based access control
- **Notifications**: Email notifications for document status changes
- **Billing & Payments**: Integrated Paystack payment gateway with subscription management
- **Subscription Management**: Full subscription lifecycle with cancellation, renewal, and plan switching

## 🔒 Security Features
- **Row Level Security**: Implemented on all database tables
- **Token-based Authentication**: Secure public access to signing pages
- **Signature Validation**: Cryptographic verification of signatures
- **Audit Logging**: Comprehensive activity tracking
- **JWT Verification**: For authenticated routes
- **Secure Storage**: Encrypted document storage with access controls

## 🚧 Development Status
The core signing flow works end to end and is covered by unit tests and an RLS security harness that run in CI on every pull request. Known gaps and deliberately deferred work (completion PDF assembly, the AI analysis UI, anonymous document preview) are listed with reasons in `CONTEXT.md` and tracked as GitHub issues — check those, not this paragraph, for the truth about any specific feature.

## 🤝 Contributing
Contributions to AutoSign are welcome. Please check the open GitHub issues for areas where help is needed.

## 📅 Project Timeline
- **v1.0**: Initial release with core signing functionality
- **v1.1**: Enhanced features and improved security
- **Future Releases**: Advanced admin features, integrations, and performance optimizations

## 💡 Project Philosophy
AutoSign is built on the principles of clarity, efficiency, adaptability, and security. The goal is to provide a reliable and user-friendly electronic signature solution that meets the needs of individuals and businesses while maintaining the highest standards of security and compliance.

## 📞 Support
For questions or support, please contact the development team.

---

Last Updated: 2026-12-13
