import { logger } from '@/lib/logger';

export interface PaystackConfig {
  publicKey: string;
}

export interface PaymentData {
  email: string;
  amount: number; // Amount in kobo (100 kobo = 1 naira)
  reference: string;
  plan?: string;
  currency?: string;
  metadata?: Record<string, unknown>;
  callback: (response: PaystackCallbackResponse) => void;
  onClose: () => void;
}

// Payload Paystack hands back to the inline-modal callback.
export interface PaystackCallbackResponse {
  reference: string;
  [key: string]: unknown;
}

// Options accepted by `PaystackPop.setup(...)`.
interface PaystackSetupOptions {
  key: string;
  email: string;
  amount: number;
  reference: string;
  plan?: string;
  currency: string;
  metadata: Record<string, unknown>;
  callback: (response: PaystackCallbackResponse) => void;
  onClose: () => void;
}

interface PaystackInlineApi {
  setup(options: PaystackSetupOptions): { openIframe: () => void };
}

// The Paystack script attaches `PaystackPop` to window when it loads.
interface PaystackWindow extends Window {
  PaystackPop?: PaystackInlineApi;
}

class PaystackService {
  private config: PaystackConfig;

  constructor() {
    const publicKey = import.meta.env.VITE_PAYSTACK_PUBLIC_KEY;
    if (!publicKey) {
      throw new Error('VITE_PAYSTACK_PUBLIC_KEY is not configured in environment variables');
    }
    
    this.config = {
      publicKey
    };
  }

  public initializePayment(paymentData: PaymentData): void {
    try {
      // Load Paystack script if not already loaded
      this.loadPaystackScript(() => {
        // Initialize the Paystack inline modal
        const handler = (window as PaystackWindow).PaystackPop!.setup({
          key: this.config.publicKey,
          email: paymentData.email,
          amount: paymentData.amount,
          reference: paymentData.reference,
          plan: paymentData.plan,
          currency: paymentData.currency || 'NGN',
          metadata: paymentData.metadata || {},
          callback: (response: PaystackCallbackResponse) => {
            logger.info('Payment successful', { reference: response.reference });
            paymentData.callback(response);
          },
          onClose: () => {
            logger.info('Payment window closed by user');
            paymentData.onClose();
          }
        });

        // Open the modal
        handler.openIframe();
      });
    } catch (error) {
      logger.error('Error initializing Paystack payment', error);
      throw error;
    }
  }

  private loadPaystackScript(callback: () => void): void {
    // Check if script is already loaded
    if ((window as PaystackWindow).PaystackPop) {
      callback();
      return;
    }

    // Create and load the script
    const script = document.createElement('script');
    script.src = 'https://js.paystack.co/v2/inline.js';
    script.async = true;
    script.onload = () => {
      callback();
    };
    script.onerror = () => {
      logger.error('Failed to load Paystack script');
      throw new Error('Failed to load Paystack script');
    };

    document.head.appendChild(script);
  }

  // Helper method to generate a unique reference for each transaction
  public generateReference(): string {
    return `autosign_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}

export const paystackService = new PaystackService();