import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface RequestBody {
  prompt: string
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
    const { prompt }: RequestBody = await req.json()

    if (!prompt || prompt.trim().length === 0) {
      throw new Error('Prompt is required')
    }

    // Get user profile and check daily limit
    const { data: userProfile, error: profileError } = await supabase
      .from('users')
      .select('daily_generation_count, last_generation_date, is_pro_member, api_key_encrypted')
      .eq('id', user.id)
      .single()

    if (profileError) {
      throw new Error('Failed to fetch user profile')
    }

    // Check daily limit (5 generations per day for free users)
    const today = new Date().toISOString().split('T')[0]
    const isNewDay = userProfile.last_generation_date !== today
    const currentCount = isNewDay ? 0 : userProfile.daily_generation_count

    if (!userProfile.is_pro_member && currentCount >= 5) {
      throw new Error('Daily generation limit reached. Upgrade to Pro for unlimited access.')
    }

    // Check if user has API key configured
    if (!userProfile.api_key_encrypted) {
      throw new Error('Please configure your OpenAI API key in Settings')
    }

    // Here you would decrypt the API key and call OpenAI API
    // For this demo, we'll simulate the AI generation
    const generatedText = `This is a simulated AI response for: "${prompt}"\n\nIn a real implementation, this would be generated using OpenAI's API with the user's encrypted API key. The content would be contextually relevant and high-quality based on the prompt provided.`
    
    // Simulate image generation (in real implementation, use DALL-E or similar)
    const generatedImageUrl = `https://img-wrapper.vercel.app/image?url=https://placehold.co/512x512/6366f1/ffffff?text=${encodeURIComponent(prompt.slice(0, 50))}`

    // Save the creation to database
    const { data: creation, error: creationError } = await supabase
      .from('creations')
      .insert({
        user_id: user.id,
        prompt,
        generated_text: generatedText,
        generated_image_url: generatedImageUrl
      })
      .select()
      .single()

    if (creationError) {
      throw new Error('Failed to save creation')
    }

    // Update user's daily count
    const newCount = currentCount + 1
    const { error: updateError } = await supabase
      .from('users')
      .update({
        daily_generation_count: newCount,
        last_generation_date: today
      })
      .eq('id', user.id)

    if (updateError) {
      console.error('Failed to update daily count:', updateError)
    }

    return new Response(
      JSON.stringify({
        success: true,
        generated_text: generatedText,
        generated_image_url: generatedImageUrl,
        creation_id: creation.id,
        remaining_generations: userProfile.is_pro_member ? 'unlimited' : Math.max(0, 5 - newCount)
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    )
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
