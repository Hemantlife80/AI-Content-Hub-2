import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface RequestBody {
  action: 'save' | 'delete'
  apiKey?: string
}

// Simple encryption/decryption (in production, use proper encryption)
function encryptApiKey(apiKey: string): string {
  // In a real implementation, use proper encryption like AES
  // This is a simple base64 encoding for demonstration
  return btoa(apiKey)
}

function decryptApiKey(encryptedKey: string): string {
  // In a real implementation, use proper decryption
  return atob(encryptedKey)
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // Initialize Supabase client
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      {
        global: {
          headers: { Authorization: req.headers.get('Authorization')! },
        },
      }
    )

    // Get authenticated user
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      throw new Error('Unauthorized')
    }

    // Parse request body
    const { action, apiKey }: RequestBody = await req.json()

    if (action === 'save') {
      if (!apiKey || !apiKey.trim()) {
        throw new Error('API key is required')
      }

      // Validate OpenAI API key format (basic validation)
      if (!apiKey.startsWith('sk-')) {
        throw new Error('Invalid OpenAI API key format')
      }

      // Encrypt and save the API key
      const encryptedKey = encryptApiKey(apiKey.trim())
      
      const { error: updateError } = await supabase
        .from('users')
        .update({ api_key_encrypted: encryptedKey })
        .eq('id', user.id)

      if (updateError) {
        throw new Error('Failed to save API key')
      }

      return new Response(
        JSON.stringify({ success: true, message: 'API key saved successfully' }),
        {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 200,
        }
      )
    } else if (action === 'delete') {
      // Delete the API key
      const { error: updateError } = await supabase
        .from('users')
        .update({ api_key_encrypted: null })
        .eq('id', user.id)

      if (updateError) {
        throw new Error('Failed to delete API key')
      }

      return new Response(
        JSON.stringify({ success: true, message: 'API key deleted successfully' }),
        {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 200,
        }
      )
    } else {
      throw new Error('Invalid action. Use "save" or "delete"')
    }
  } catch (error) {
    return new Response(
      JSON.stringify({
        success: false,
        error: error.message
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400,
      }
    )
  }
})
