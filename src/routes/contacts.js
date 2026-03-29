import { authenticate } from '../middleware/auth.js'
import { supabase } from '../config/db.js'
import { parse } from 'csv-parse/sync'

export default async function contactRoutes(app) {

  // ── Lists ──────────────────────────────────────────────────────

  // GET /contacts/lists
  app.get('/lists', { preHandler: authenticate }, async (req, reply) => {
    const { data, error } = await supabase
      .from('contact_lists')
      .select('id, name, created_at')
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: false })

    if (error) throw error

    // Get contact counts per list
    const listsWithCount = await Promise.all(data.map(async (list) => {
      const { count } = await supabase
        .from('contacts')
        .select('*', { count: 'exact', head: true })
        .eq('list_id', list.id)
      return { ...list, contact_count: count || 0 }
    }))

    return { lists: listsWithCount }
  })

  // POST /contacts/lists
  app.post('/lists', { preHandler: authenticate }, async (req, reply) => {
    const { name } = req.body
    if (!name?.trim()) return reply.status(400).send({ error: 'name is required' })

    const { data, error } = await supabase
      .from('contact_lists')
      .insert({ user_id: req.user.id, name: name.trim() })
      .select()
      .single()

    if (error) throw error
    return reply.status(201).send({ ...data, contact_count: 0 })
  })

  // PUT /contacts/lists/:id
  app.put('/lists/:id', { preHandler: authenticate }, async (req, reply) => {
    const { name } = req.body
    const { data, error } = await supabase
      .from('contact_lists')
      .update({ name })
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .select()
      .single()

    if (error || !data) return reply.status(404).send({ error: 'List not found' })
    return data
  })

  // DELETE /contacts/lists/:id
  app.delete('/lists/:id', { preHandler: authenticate }, async (req, reply) => {
    const { error } = await supabase
      .from('contact_lists')
      .delete()
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)

    if (error) throw error
    return { message: 'List deleted' }
  })

  // ── Contacts ───────────────────────────────────────────────────

  // GET /contacts/lists/:id/contacts
  app.get('/lists/:id/contacts', { preHandler: authenticate }, async (req, reply) => {
    const page   = parseInt(req.query.page  || 1)
    const limit  = Math.min(parseInt(req.query.limit || 50), 500)
    const search = req.query.search || ''
    const tag    = req.query.tag    || ''
    const status = req.query.status || ''
    const offset = (page - 1) * limit

    let query = supabase
      .from('contacts')
      .select('*', { count: 'exact' })
      .eq('list_id', req.params.id)
      .eq('user_id', req.user.id)
      .range(offset, offset + limit - 1)
      .order('created_at', { ascending: false })

    if (search) {
      query = query.or(
        `email.ilike.%${search}%,first_name.ilike.%${search}%,last_name.ilike.%${search}%,company.ilike.%${search}%`
      )
    }

    if (tag) query = query.like('tags', `%${tag}%`)

    if (status === 'unsubscribed') query = query.eq('unsubscribed', true)
    else if (status === 'bounced') query = query.eq('bounced', true)
    else if (status === 'active')  query = query.eq('unsubscribed', false).eq('bounced', false)

    const { data, count, error } = await query
    if (error) throw error

    return {
      contacts: data,
      total: count,
      page,
      pages: Math.ceil(count / limit)
    }
  })

  // POST /contacts/lists/:id/contacts
  app.post('/lists/:id/contacts', { preHandler: authenticate }, async (req, reply) => {
    const { email, first_name = '', last_name = '', company = '',
            phone = '', tags = '', custom1 = '', custom2 = '' } = req.body

    if (!email) return reply.status(400).send({ error: 'email is required' })

    // Verify list belongs to user
    const { data: list } = await supabase
      .from('contact_lists')
      .select('id')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .single()

    if (!list) return reply.status(404).send({ error: 'List not found' })

    const { data, error } = await supabase
      .from('contacts')
      .upsert({
        list_id: req.params.id,
        user_id: req.user.id,
        email: email.toLowerCase().trim(),
        first_name, last_name, company, phone, tags, custom1, custom2
      }, { onConflict: 'list_id,email' })
      .select()
      .single()

    if (error) throw error
    return reply.status(201).send(data)
  })

  // POST /contacts/lists/:id/import  (CSV upload)
  app.post('/lists/:id/import', { preHandler: authenticate }, async (req, reply) => {
    const list_id = req.params.id

    // Verify list belongs to user
    const { data: list } = await supabase
      .from('contact_lists')
      .select('id')
      .eq('id', list_id)
      .eq('user_id', req.user.id)
      .single()

    if (!list) return reply.status(404).send({ error: 'List not found' })

    const data = await req.file()
    const buffer = await data.toBuffer()
    const csvText = buffer.toString('utf-8')

    let rows
    try {
      rows = parse(csvText, {
        columns: true,
        skip_empty_lines: true,
        trim: true
      })
    } catch (err) {
      return reply.status(400).send({ error: `CSV parse error: ${err.message}` })
    }

    let imported = 0, skipped = 0, duplicates = 0, errors = 0

    // Batch insert in chunks of 100
    const CHUNK = 100
    for (let i = 0; i < rows.length; i += CHUNK) {
      const chunk = rows.slice(i, i + CHUNK)
      const records = []

      for (const row of chunk) {
        const email = (row.email || row.Email || row.EMAIL || '').toLowerCase().trim()
        if (!email || !email.includes('@')) { skipped++; continue }

        records.push({
          list_id,
          user_id: req.user.id,
          email,
          first_name: row.first_name || row['First Name'] || '',
          last_name:  row.last_name  || row['Last Name']  || '',
          company:    row.company    || row.Company        || '',
          phone:      row.phone      || row.Phone          || '',
          tags:       row.tags       || row.Tags           || '',
          custom1:    row.custom1    || row.Custom1        || '',
          custom2:    row.custom2    || row.Custom2        || '',
        })
      }

      if (!records.length) continue

      const { data: inserted, error } = await supabase
        .from('contacts')
        .upsert(records, {
          onConflict: 'list_id,email',
          ignoreDuplicates: false  // update existing
        })
        .select()

      if (error) {
        errors += records.length
      } else {
        imported += inserted?.length || 0
      }
    }

    return { imported, skipped, duplicates, errors }
  })

  // PUT /contacts/:id
  app.put('/:id', { preHandler: authenticate }, async (req, reply) => {
    const { user_id, list_id, ...updates } = req.body

    const { data, error } = await supabase
      .from('contacts')
      .update(updates)
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .select()
      .single()

    if (error || !data) return reply.status(404).send({ error: 'Contact not found' })
    return data
  })

  // DELETE /contacts/:id
  app.delete('/:id', { preHandler: authenticate }, async (req, reply) => {
    const { error } = await supabase
      .from('contacts')
      .delete()
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)

    if (error) throw error
    return { message: 'Contact deleted' }
  })

  // POST /contacts/:id/unsubscribe
  app.post('/:id/unsubscribe', { preHandler: authenticate }, async (req, reply) => {
    const { value = true } = req.body

    const { data, error } = await supabase
      .from('contacts')
      .update({ unsubscribed: value })
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .select('unsubscribed')
      .single()

    if (error || !data) return reply.status(404).send({ error: 'Contact not found' })
    return data
  })

  // GET /contacts/lists/:id/tags
  app.get('/lists/:id/tags', { preHandler: authenticate }, async (req, reply) => {
    const { data, error } = await supabase
      .from('contacts')
      .select('tags')
      .eq('list_id', req.params.id)
      .eq('user_id', req.user.id)
      .not('tags', 'eq', '')

    if (error) throw error

    const tagSet = new Set()
    for (const row of data) {
      if (row.tags) {
        row.tags.split(',').map(t => t.trim()).filter(Boolean).forEach(t => tagSet.add(t))
      }
    }

    return { tags: [...tagSet].sort() }
  })
}
