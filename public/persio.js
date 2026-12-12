/** A dependency-free ES module. Use a scoped key in client applications. */
export class Persio {
  constructor({ id, token, url = new URL(import.meta.url).origin }) {
    if (!/^db_[\w-]+$/.test(id) || !token) throw new Error('Provide database id and token')
    const endpoint = url.replace(/\/$/, '') + '/' + id
    const headers = { Authorization: 'Bearer ' + token }
    async function request(path, method = 'GET', body, version) {
      const response = await fetch(endpoint + '/' + path, {
        method,
        credentials: 'omit',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
          ...(version ? { 'If-Match': String(version) } : {}),
        },
        body: JSON.stringify(body),
      })
      const json = await response.json()
      if (!response.ok) throw Object.assign(new Error(json.error), { status: response.status })
      return json
    }
    this.describe = () => request('describe')
    this.subscribe = async (onChange, signal) => {
      const response = await fetch(endpoint + '/events', { headers, credentials: 'omit', signal })
      if (!response.ok) throw new Error('Subscription failed: ' + response.status)
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      let buffer = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) return
        buffer += value
        const events = buffer.split('\n\n')
        buffer = events.pop()
        for (const event of events) if (event.startsWith('data: ')) onChange(JSON.parse(event.slice(6)))
      }
    }
    this.collection = (name) => {
      if (!/^[a-zA-Z][\w-]*$/.test(name)) throw new Error('Invalid collection')
      const path = (id) => name + '/' + encodeURIComponent(id)
      return {
        findAll: (filters = {}) => request(name + '?' + new URLSearchParams(filters)),
        get: (id) => request(path(id)),
        create: (data) => request(name, 'POST', data),
        update: (id, patch, version) => request(path(id), 'PATCH', patch, version),
        replace: (id, data, version) => request(path(id), 'PUT', data, version),
        delete: (id, version) => request(path(id), 'DELETE', undefined, version),
      }
    }
    return new Proxy(this, {
      get: (target, key) =>
        key in target || typeof key !== 'string' || key === 'then' ? target[key] : target.collection(key),
    })
  }
}
