import { useState, useEffect } from "react";
import Sidebar from "../Sidebar";
import { 
  getKnowledgeList, 
  uploadKnowledgeFile, 
  uploadKnowledgeManual, 
  deleteKnowledgeItem,
  reindexKnowledge,
} from "../../services/agentService";
import { 
  FileText, 
  Upload, 
  Trash2, 
  Eye, 
  Search, 
  Database, 
  Plus, 
  X,
  FileCode,
  BookOpen,
  RefreshCw,
} from "lucide-react";
import "./KnowledgeManagement.css";

function KnowledgeManagement() {
  const [knowledgeList, setKnowledgeList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [activeTab, setActiveTab] = useState("file"); // "file" | "manual"
  
  // File upload state
  const [selectedFile, setSelectedFile] = useState(null);
  const [docTitle, setDocTitle] = useState("");
  
  // Manual text state
  const [manualTitle, setManualTitle] = useState("");
  const [manualContent, setManualContent] = useState("");
  
  // Search and view state
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedDoc, setSelectedDoc] = useState(null); // Document for view modal
  const [message, setMessage] = useState({ text: "", type: "" }); // { text: "", type: "success" | "error" }

  const loadKnowledge = async () => {
    setLoading(true);
    try {
      const data = await getKnowledgeList();
      setKnowledgeList(data);
    } catch (error) {
      console.error("Error cargando base de conocimiento RAG", error);
      showMsg("Error al obtener la lista de documentos.", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadKnowledge();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showMsg = (text, type) => {
    setMessage({ text, type });
    setTimeout(() => setMessage({ text: "", type: "" }), 5000);
  };

  const handleReindexRag = async () => {
    setUploading(true);
    try {
      const res = await reindexKnowledge();
      showMsg(res.message || "Base RAG re-indexada.", "success");
      await loadKnowledge();
    } catch {
      showMsg("No se pudo re-indexar la base RAG.", "error");
    } finally {
      setUploading(false);
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setSelectedFile(file);
      // Auto-set title from file name without extension
      const nameWithoutExt = file.name.rsplit ? file.name.rsplit('.', 1)[0] : file.name.substring(0, file.name.lastIndexOf('.'));
      setDocTitle(nameWithoutExt || file.name);
    }
  };

  const handleFileUpload = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      showMsg("Por favor, selecciona un archivo (.pdf o .txt).", "error");
      return;
    }

    setUploading(true);
    const formData = new FormData();
    formData.append("file", selectedFile);
    if (docTitle.trim()) {
      formData.append("title", docTitle.trim());
    }

    try {
      const res = await uploadKnowledgeFile(formData);
      if (res.success) {
        showMsg(res.message, "success");
        setSelectedFile(null);
        setDocTitle("");
        loadKnowledge();
      } else {
        showMsg(res.error || "Ocurrió un error al subir el archivo.", "error");
      }
    } catch (error) {
      console.error("Error subiendo archivo", error);
      const errMsg = error.response?.data?.error || "Error de conexión con el servidor.";
      showMsg(errMsg, "error");
    } finally {
      setUploading(false);
    }
  };

  const handleManualUpload = async (e) => {
    e.preventDefault();
    if (!manualTitle.trim() || !manualContent.trim()) {
      showMsg("Por favor, ingresa título y contenido.", "error");
      return;
    }

    setUploading(true);
    try {
      const res = await uploadKnowledgeManual(manualTitle.trim(), manualContent.trim());
      if (res.success) {
        showMsg(res.message, "success");
        setManualTitle("");
        setManualContent("");
        loadKnowledge();
      } else {
        showMsg(res.error || "Error al guardar el fragmento.", "error");
      }
    } catch (error) {
      console.error("Error guardando fragmento manual", error);
      const errMsg = error.response?.data?.error || "Error de conexión con el servidor.";
      showMsg(errMsg, "error");
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("¿Estás seguro de que deseas eliminar este fragmento de la base de conocimiento? El bot perderá acceso a esta información.")) {
      return;
    }

    try {
      const res = await deleteKnowledgeItem(id);
      if (res.success) {
        showMsg(res.message, "success");
        loadKnowledge();
      } else {
        showMsg(res.error || "Error al eliminar el fragmento.", "error");
      }
    } catch (error) {
      console.error("Error al eliminar item RAG", error);
      showMsg("Error al eliminar el fragmento.", "error");
    }
  };

  // Filter list by query
  const filteredList = knowledgeList.filter(doc => {
    const query = searchQuery.toLowerCase();
    return (
      doc.title.toLowerCase().includes(query) ||
      doc.source.toLowerCase().includes(query) ||
      doc.content_snippet.toLowerCase().includes(query)
    );
  });

  // Calculate some simple statistics
  const distinctSources = new Set(knowledgeList.map(doc => doc.source)).size;

  return (
    <div className="layout">
      <Sidebar />

      <div className="content">
        {/* HEADER */}
        <header className="rag-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "1rem" }}>
          <div>
            <h1>Base de Conocimiento IA (RAG)</h1>
            <p className="subtitle">
              Sube y gestiona la documentación de la Fundación Unifranz utilizada por los agentes inteligentes
            </p>
          </div>
          <button
            type="button"
            onClick={handleReindexRag}
            disabled={uploading}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "0.6rem 1rem",
              borderRadius: "10px",
              border: "1px solid #cbd5e1",
              background: "#ffffff",
              color: "#0f172a",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            <RefreshCw size={15} /> Re-indexar RAG
          </button>
        </header>

        {/* FEEDBACK MESSAGE */}
        {message.text && (
          <div className={`message-toast ${message.type}`}>
            {message.text}
          </div>
        )}

        {/* METRICS */}
        <section className="rag-metrics">
          <div className="metric-card">
            <div className="metric-icon-wrapper blue">
              <Database size={20} />
            </div>
            <div className="metric-data">
              <h3>Fragmentos Totales</h3>
              <p>{knowledgeList.length}</p>
            </div>
          </div>

          <div className="metric-card">
            <div className="metric-icon-wrapper teal">
              <FileText size={20} />
            </div>
            <div className="metric-data">
              <h3>Documentos Origen</h3>
              <p>{distinctSources}</p>
            </div>
          </div>

          <div className="metric-card">
            <div className="metric-icon-wrapper purple">
              <BookOpen size={20} />
            </div>
            <div className="metric-data">
              <h3>Búsqueda Activa</h3>
              <p>Híbrida RAG</p>
            </div>
          </div>
        </section>

        {/* UPLOAD & CONTROLS */}
        <section className="rag-controls">
          <div className="control-card">
            <div className="tabs">
              <button 
                className={`tab-btn ${activeTab === "file" ? "active" : ""}`}
                onClick={() => setActiveTab("file")}
              >
                <Upload size={16} />
                Subir Documento PDF / TXT
              </button>
              <button 
                className={`tab-btn ${activeTab === "manual" ? "active" : ""}`}
                onClick={() => setActiveTab("manual")}
              >
                <Plus size={16} />
                Carga Manual de Texto
              </button>
            </div>

            <div className="tab-content">
              {activeTab === "file" ? (
                <form onSubmit={handleFileUpload} className="upload-form">
                  <div className="file-dropzone">
                    <input 
                      type="file" 
                      id="fileInput" 
                      accept=".pdf,.txt" 
                      onChange={handleFileChange}
                      className="hidden-file-input"
                    />
                    <label htmlFor="fileInput" className="dropzone-label">
                      <div className="upload-icon-circle">
                        <Upload size={28} />
                      </div>
                      {selectedFile ? (
                        <div className="file-info">
                          <span className="file-name">{selectedFile.name}</span>
                          <span className="file-size">({(selectedFile.size / 1024).toFixed(1)} KB)</span>
                        </div>
                      ) : (
                        <div className="dropzone-text">
                          <span className="primary-text">Selecciona un archivo PDF o TXT</span>
                          <span className="secondary-text">Arrastra el archivo aquí o haz clic para buscar</span>
                        </div>
                      )}
                    </label>
                  </div>

                  <div className="form-group">
                    <label>Título del Documento (Opcional)</label>
                    <input 
                      type="text" 
                      placeholder="Ej. Manual de Voluntarios de Campo" 
                      value={docTitle}
                      onChange={(e) => setDocTitle(e.target.value)}
                    />
                  </div>

                  <button 
                    type="submit" 
                    className="submit-btn" 
                    disabled={uploading || !selectedFile}
                  >
                    {uploading ? (
                      <span className="spinner-wrapper">
                        <span className="spinner"></span>
                        Indexando y Calculando Vectores...
                      </span>
                    ) : (
                      "Procesar e Indexar Documento"
                    )}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleManualUpload} className="upload-form">
                  <div className="form-group">
                    <label>Título del Fragmento</label>
                    <input 
                      type="text" 
                      placeholder="Ej. Límites de Horas de Campaña de Invierno" 
                      value={manualTitle}
                      onChange={(e) => setManualTitle(e.target.value)}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label>Contenido Normativo / Informativo</label>
                    <textarea 
                      placeholder="Escribe la información detallada que quieres que el bot aprenda y utilice para RAG..." 
                      rows={6}
                      value={manualContent}
                      onChange={(e) => setManualContent(e.target.value)}
                      required
                    />
                  </div>

                  <button 
                    type="submit" 
                    className="submit-btn" 
                    disabled={uploading}
                  >
                    {uploading ? (
                      <span className="spinner-wrapper">
                        <span className="spinner"></span>
                        Indexando...
                      </span>
                    ) : (
                      "Guardar Fragmento"
                    )}
                  </button>
                </form>
              )}
            </div>
          </div>
        </section>

        {/* LIST TABLE */}
        <section className="rag-list-section">
          <div className="list-card">
            <div className="list-card-header">
              <h2>Biblioteca de Conocimiento RAG ({filteredList.length})</h2>
              
              <div className="search-box">
                <Search size={18} className="search-icon" />
                <input 
                  type="text" 
                  placeholder="Buscar por título, origen o contenido..." 
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>

            {loading ? (
              <div className="table-loading">Cargando base de conocimiento...</div>
            ) : filteredList.length === 0 ? (
              <div className="empty-table-state">
                <FileCode size={40} />
                <h3>No se encontraron registros</h3>
                <p>Intenta subir un archivo PDF/TXT o cargar un texto para comenzar.</p>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="rag-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Título</th>
                      <th>Archivo Origen</th>
                      <th>Vista Previa</th>
                      <th>Fecha Carga</th>
                      <th className="actions-header">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredList.map((doc) => (
                      <tr key={doc.id}>
                        <td className="doc-id">#{doc.id}</td>
                        <td className="doc-title">{doc.title}</td>
                        <td className="doc-source">
                          <span className={`source-badge ${doc.source === "Carga Manual" ? "manual" : "file"}`}>
                            {doc.source}
                          </span>
                        </td>
                        <td className="doc-snippet">{doc.content_snippet}</td>
                        <td className="doc-date">{doc.created_at}</td>
                        <td className="doc-actions">
                          <button 
                            className="action-btn view" 
                            title="Ver completo"
                            onClick={() => {
                              setSelectedDoc(doc);
                            }}
                          >
                            <Eye size={16} />
                          </button>
                          <button 
                            className="action-btn delete" 
                            title="Eliminar"
                            onClick={() => handleDelete(doc.id)}
                          >
                            <Trash2 size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* VIEW MODAL */}
      {selectedDoc && (
        <div className="rag-modal-overlay" onClick={() => setSelectedDoc(null)}>
          <div className="rag-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{selectedDoc.title}</h3>
              <button className="close-btn" onClick={() => setSelectedDoc(null)}>
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div className="modal-metadata">
                <span className="meta-badge">Origen: {selectedDoc.source}</span>
                <span className="meta-badge">Fecha: {selectedDoc.created_at}</span>
              </div>
              <div className="modal-content-text">
                {/* Fallback to snippet if full content is not loaded, but wait, we will modify views.py to return full content! */}
                {selectedDoc.content || selectedDoc.content_snippet}
              </div>
            </div>
            <div className="modal-footer">
              <button className="close-action-btn" onClick={() => setSelectedDoc(null)}>
                Cerrar Vista
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default KnowledgeManagement;
