import { useEffect, useState } from 'react'
import { X, Plus, Trash2, Save, Eye, EyeOff } from 'lucide-react'
import { envVarsApi } from '../api/client'

export default function EnvVarSidebar({ project, onClose }) {
  const [vars, setVars] = useState([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [revealed, setRevealed] = useState({})

  useEffect(() => {
    if (project?.id) {
      envVarsApi.get(project.id).then(setVars).catch(() => setVars([]))
    }
  }, [project?.id])

  const addRow = () => setVars(v => [...v, { _tempId: Date.now(), variable_name: '', value: '' }])

  const removeRow = idx => setVars(v => v.filter((_, i) => i !== idx))

  const updateRow = (idx, field, val) =>
    setVars(v => v.map((r, i) => (i === idx ? { ...r, [field]: val } : r)))

  const canSave = vars.every(v => v.variable_name.trim() && v.value.trim())

  const save = async () => {
    if (!canSave) return
    setSaving(true)
    setError('')
    try {
      const saved = await envVarsApi.save(project.id, vars)
      setVars(saved)
    } catch {
      setError('Failed to save. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />

      {/* Panel */}
      <div className="relative w-[480px] bg-white h-full flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="font-semibold text-slate-800">Environment Variables</h2>
            <p className="text-xs text-slate-500 mt-0.5">{project?.name}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={addRow}
              className="flex items-center gap-1.5 text-sm text-blue-600 hover:text-blue-700 font-medium px-3 py-1.5 rounded-lg hover:bg-blue-50 transition-colors"
            >
              <Plus size={15} /> Add
            </button>
            <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-lg transition-colors">
              <X size={18} className="text-slate-500" />
            </button>
          </div>
        </div>

        {/* Table – scrollable */}
        <div className="flex-1 overflow-y-auto">
          {vars.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-slate-400">
              <p className="text-sm">No variables yet.</p>
              <button onClick={addRow} className="mt-3 btn-primary flex items-center gap-1">
                <Plus size={14} /> Add first variable
              </button>
            </div>
          ) : (
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-th w-5/12">Variable</th>
                  <th className="table-th">Value</th>
                  <th className="table-th w-16"></th>
                </tr>
              </thead>
              <tbody>
                {vars.map((v, idx) => {
                  const key = v.id ?? v._tempId
                  const show = revealed[key]
                  return (
                    <tr key={key} className="group">
                      <td className="table-td">
                        <input
                          className="w-full text-sm border border-slate-200 rounded px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-400"
                          placeholder="VARIABLE_NAME"
                          value={v.variable_name}
                          onChange={e => updateRow(idx, 'variable_name', e.target.value)}
                        />
                      </td>
                      <td className="table-td">
                        <div className="flex items-center gap-1">
                          <input
                            className="w-full text-sm border border-slate-200 rounded px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-400"
                            type={show ? 'text' : 'password'}
                            placeholder="value"
                            value={v.value}
                            onChange={e => updateRow(idx, 'value', e.target.value)}
                          />
                          <button
                            onClick={() => setRevealed(r => ({ ...r, [key]: !r[key] }))}
                            className="p-1 text-slate-400 hover:text-slate-600"
                          >
                            {show ? <EyeOff size={14} /> : <Eye size={14} />}
                          </button>
                        </div>
                      </td>
                      <td className="table-td">
                        <button
                          onClick={() => removeRow(idx)}
                          className="p-1.5 text-slate-300 hover:text-red-500 transition-colors"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between gap-3">
          {error && <p className="text-red-500 text-xs flex-1">{error}</p>}
          {!canSave && vars.length > 0 && (
            <p className="text-amber-500 text-xs flex-1">Fill in all variable names and values to save.</p>
          )}
          <div className="flex gap-2 ml-auto">
            <button onClick={onClose} className="btn-secondary">Cancel</button>
            <button
              onClick={save}
              disabled={!canSave || saving}
              className="btn-primary flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Save size={14} />
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
