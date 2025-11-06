// A simple HMAC-SHA512 implementation for Paystack webhook verification in Deno
export async function verifyPaystackSignature(payload: string, signature: string, secret: string): Promise<boolean> {
  // Create HMAC hash of the payload using the secret
  const encoder = new TextEncoder();
  const keyBuffer = encoder.encode(secret);
  const dataBuffer = encoder.encode(payload);

  // Import the key
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBuffer,
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );

  // Sign the data
  const signatureBuffer = await crypto.subtle.sign('HMAC', cryptoKey, dataBuffer);
  
  // Convert the signature to hex string for comparison
  const computedSignature = Array.from(new Uint8Array(signatureBuffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');

  // Compare the computed signature with the received signature
  return computedSignature === signature;
}