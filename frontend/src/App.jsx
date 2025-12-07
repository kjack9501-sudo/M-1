import React, { useEffect, useMemo, useState, useCallback, useRef } from "react";
// Import Network from vis-network
import { Network } from "vis-network/standalone";
import Auth from "./Auth";

const API_BASE_URL = "http://localhost:8000"; // Hardcoding for debugging "Failed to fetch"

function App() {  
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authToken, setAuthToken] = useState(null);
  const [health, setHealth] = useState(null);
  const [files, setFiles] = useState([]);
  const [processing, setProcessing] = useState(false);
  const [sessionId, setSessionId] = useState("");
  const [message, setMessage] = useState("");
  const [warnings, setWarnings] = useState([]);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const [documentContextMessage, setDocumentContextMessage] = useState(""); // For backend message

  // New state for selected files in Ask questions section
  const [selectedFilesForAsk, setSelectedFilesForAsk] = useState([]);
  // State for managing the visibility of the custom dropdown
  const [showAskDropdown, setShowAskDropdown] = useState(false);

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      // Logic to check if click is outside any dropdown
      // For Ask questions dropdown
      const askDropdownContainer = document.querySelector(".form-group .custom-dropdown-container");
      if (askDropdownContainer && !askDropdownContainer.contains(event.target)) {
        setShowAskDropdown(false);
      }
      // For Compare documents dropdown
      const compareDropdownContainer = document.querySelector(".compare-dropdown-container");
      if (compareDropdownContainer && !compareDropdownContainer.contains(event.target)) {
        setShowCompareDropdown(false);
      }
      // For Duplicate documents dropdown
      const duplicateDropdownContainer = document.querySelector(".duplicate-dropdown-container");
      if (duplicateDropdownContainer && !duplicateDropdownContainer.contains(event.target)) {
        setShowDuplicateDropdown(false);
      }
      // For Timeline documents dropdown
      const timelineDropdownContainer = document.querySelector(".timeline-dropdown-container");
      if (timelineDropdownContainer && !timelineDropdownContainer.contains(event.target)) {
        setShowTimelineDropdown(false);
      }
      // For Summarization documents dropdown
      const summarizationDropdownContainer = document.querySelector(".summarization-dropdown-container");
      if (summarizationDropdownContainer && !summarizationDropdownContainer.contains(event.target)) {
        setShowSummarizationDropdown(false);
      }
      // For Knowledge Graph documents dropdown
      const kgDropdownContainer = document.querySelector(".kg-dropdown-container");
      if (kgDropdownContainer && !kgDropdownContainer.contains(event.target)) {
        setShowKgDropdown(false);
      }
      // For Download documents dropdown
      const downloadDropdownContainer = document.querySelector(".download-dropdown-container");
      if (downloadDropdownContainer && !downloadDropdownContainer.contains(event.target)) {
        setShowDownloadDropdown(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []); // Empty dependency array means this effect runs once on mount and cleans up on unmount


  // New state for multi-document comparison
  const [comparisonQuery, setComparisonQuery] = useState("");
  const [comparisonResult, setComparisonResult] = useState("");
  const [comparing, setComparing] = useState(false);
  const [selectedFilesForCompare, setSelectedFilesForCompare] = useState([]); // New state for comparison files
  const [showCompareDropdown, setShowCompareDropdown] = useState(false); // State for managing dropdown visibility

  // New state for duplicate detection
  const [selectedFilesForDuplicates, setSelectedFilesForDuplicates] = useState([]); // Changed to List[str]
  const [duplicateResults, setDuplicateResults] = useState(null);
  const [detectingDuplicates, setDetectingDuplicates] = useState(false);
  const [duplicateReports, setDuplicateReports] = useState(null); // To store list of reports
  const [showDuplicateDropdown, setShowDuplicateDropdown] = useState(false); // State for managing dropdown visibility

  // New state for timeline extraction
  const [timelineResults, setTimelineResults] = useState(null);
  const [extractingTimeline, setExtractingTimeline] = useState(false);
  const [selectedFilesForTimeline, setSelectedFilesForTimeline] = useState([]); // Changed to List[str]
  const [timelineErrorMessage, setTimelineErrorMessage] = useState(""); // New state for timeline-specific errors
  const [showTimelineDropdown, setShowTimelineDropdown] = useState(false); // State for managing dropdown visibility

  // New state for document summarization
  const [summarizationResults, setSummarizationResults] = useState(null); // Changed to store multiple results
  const [summarizationMessage, setSummarizationMessage] = useState(""); // New state for backend message
  const [summarizing, setSummarizing] = useState(false);
  const [selectedFilesForSummarization, setSelectedFilesForSummarization] = useState([]); // Changed to List[str]
  const [showSummarizationDropdown, setShowSummarizationDropdown] = useState(false); // State for managing dropdown visibility

  // New state for knowledge graph
  const [kgResults, setKgResults] = useState(null);
  const [generatingKg, setGeneratingKg] = useState(false);
  const [selectedFilesForKg, setSelectedFilesForKg] = useState([]); // Changed to List[str]
  const [kgExtractionMethod, setKgExtractionMethod] = useState("spacy"); // Default to spacy
  const [kgMergeDocuments, setKgMergeDocuments] = useState(false); // Default to not merging
  const [kgErrorMessage, setKgErrorMessage] = useState("");
  const [showKgDropdown, setShowKgDropdown] = useState(false); // State for managing dropdown visibility

  // New state for download feature
  const [selectedFilesForDownload, setSelectedFilesForDownload] = useState([]);
  const [downloadFormat, setDownloadFormat] = useState("pdf");
  const [downloading, setDownloading] = useState(false);
  const [showDownloadDropdown, setShowDownloadDropdown] = useState(false);

  // State for sidebar navigation
  const [activeFeature, setActiveFeature] = useState("upload"); // Default to upload



  useEffect(() => {
    // Check for existing authentication token on mount
    const token = localStorage.getItem("auth_token");
    if (token) {
      validateToken(token);
    } else {
      // No token found, ensure user is not authenticated
      setIsAuthenticated(false);
      setAuthToken(null);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      fetchHealth();
    }
  }, [isAuthenticated]);


  const validateToken = async (token) => {
    try {
      const res = await fetch(`${API_BASE_URL}/validate_token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token }),
      });
      if (!res.ok) {
        throw new Error("Token validation request failed");
      }
      const data = await res.json();
      if (data.valid) {
        setAuthToken(token);
        setIsAuthenticated(true);
        // Ensure token is stored in localStorage
        localStorage.setItem("auth_token", token);
      } else {
        localStorage.removeItem("auth_token");
        localStorage.removeItem("user_email");
        setIsAuthenticated(false);
        setAuthToken(null);
      }
    } catch (err) {
      console.error("Token validation failed:", err);
      localStorage.removeItem("auth_token");
      localStorage.removeItem("user_email");
      setIsAuthenticated(false);
      setAuthToken(null);
    }
  };

  const handleLogin = (token) => {
    setAuthToken(token);
    setIsAuthenticated(true);
  };

  const handleLogout = () => {
    localStorage.removeItem("auth_token");
    localStorage.removeItem("user_email");
    setAuthToken(null);
    setIsAuthenticated(false);
  };

  useEffect(() => {
    if (files.length > 0) {
      // Initialize with all files selected for new multi-select fields
      const allFileNames = files.map(f => f.name);
      setSelectedFilesForAsk(allFileNames); // Default to all selected for Q&A
      setSelectedFilesForDuplicates(allFileNames);
      setSelectedFilesForTimeline(allFileNames);
      setSelectedFilesForSummarization(allFileNames);
      setSelectedFilesForKg(allFileNames);
      setSelectedFilesForDownload(allFileNames);
      if (files.length >= 2) {
        setSelectedFilesForCompare(allFileNames); // Default to all selected if 2 or more files
      }
    } else {
      setSelectedFilesForDuplicates([]);
      setSelectedFilesForTimeline([]);
      setSelectedFilesForSummarization([]);
      setSelectedFilesForKg([]);
      setSelectedFilesForAsk([]);
      setSelectedFilesForCompare([]);
      setSelectedFilesForDownload([]);
    }
  }, [files]);

  // Update useMemo for selectedFileObjectForKg to handle multiple selected files
  // This will now refer to the list of selected files instead of a single object
  // If the KG is merged, the individual file objects are less relevant here.
  // For now, removing this memo as its original purpose was for a single file.
  // We\`ll address multi-file context within the KG handler itself.

  // Re-evaluating existing useMemos:
  // selectedFileObjectForKg is now replaced by selectedFilesForKg
  // selectedFileObjectForDuplicates is now replaced by selectedFilesForDuplicates
  // selectedFileObjectForTimeline is now replaced by selectedFilesForTimeline
  // selectedFileObjectForSummarization is now replaced by selectedFilesForSummarization

  // The usage of these memos will need to be updated or removed
  // Removing them now and will re-introduce if specifically needed for single-file logic
  // within a multi-file context. For instance, if one of the selected files is
  // given special treatment.


  const statusBadges = useMemo(() => {
    if (!health) return [];
    return [
      {
        label: "Google API key",
        ready: health.google_api_key,
      },
    ];
  }, [health]);

  const fetchHealth = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/health`);
      if (!res.ok) throw new Error("Failed to load health status.");
      const data = await res.json();
      setHealth(data);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleFileChange = (event) => {
    const newlySelectedFiles = Array.from(event.target.files || []);
    console.log("Newly selected files from input:", newlySelectedFiles);
    console.log("Number of newly selected files:", newlySelectedFiles.length);

    // Use a functional update to ensure we have the latest `prevFiles`
    setFiles((prevFiles) => {
      // Filter out files that already exist by name and size to prevent duplicates on sequential uploads
      const uniqueNewFiles = newlySelectedFiles.filter(newFile =>
        !prevFiles.some(existingFile => existingFile.name === newFile.name && existingFile.size === newFile.size)
      );
      
      const filesToProcess = [...prevFiles, ...uniqueNewFiles];

      // Immediately process files after they are selected/added to state
      if (filesToProcess.length > 0) {
        setProcessing(true);
        setError("");
        setAnswer("");
        setQuestion(""); // Clear previous question when new files are uploaded
        setSessionId(""); // Clear session to indicate new processing

        const processFilesAsync = async () => {
          try {
            const formData = new FormData();
            filesToProcess.forEach((file) => formData.append("files", file));

            const res = await fetch(`${API_BASE_URL}/process`, {
              method: "POST",
              body: formData,
            });

            if (!res.ok) {
              const detail = await res.json().catch(() => ({}));
              throw new Error(detail.detail || "Processing failed.");
            }

            const data = await res.json();
            setSessionId(data.session_id);
            setMessage(data.message);
            setWarnings(data.warnings || []);
          } catch (err) {
            setError(err.message);
          } finally {
            setProcessing(false);
          }
        };
        processFilesAsync();
      }

      setWarnings([]);
      setMessage("");
      setError("");
      // setSessionId(""); // Moved inside processFilesAsync
      setAnswer("");
      
      return filesToProcess;
    });
  };

  // handleProcess function is no longer needed as logic is integrated into handleFileChange.


  const handleAsk = async (event) => {
    event.preventDefault();
    if (!question.trim()) {
      setError("Please enter a question.");
      return;
    }
    if (!sessionId) {
      setError("Upload and process documents first to unlock Q&A."); // Updated message
      return;
    }
    if (selectedFilesForAsk.length === 0) {
      setError("Please select at least one document to ask a question.");
      return;
    }

      setAsking(true);
      setError("");
      setDocumentContextMessage(""); // Clear previous context message

    try {
      const res = await fetch(`${API_BASE_URL}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, question, selected_files: selectedFilesForAsk }),
      });

      if (!res.ok) {
        const detail = await res.json().catch(() => ({}));
        throw new Error(detail.detail || "Unable to generate answer.");
      }

      const data = await res.json();
      setAnswer(data.answer);
      setDocumentContextMessage(data.document_context_message); // Set the document context message
    } catch (err) {
      setError(err.message);
    } finally {
      setAsking(false);
    }
  };

  const handleCompare = async (event) => {
    event.preventDefault();
    if (!comparisonQuery.trim()) {
      setError("Please enter a comparison query.");
      return;
    }
    if (!sessionId) {
      setError("Upload and process documents first to enable comparison."); // Updated message
      return;
    }

    setComparing(true);
    setError("");
    setComparisonResult(""); // Clear previous comparison result
    setDocumentContextMessage(""); // Clear previous context message

    if (selectedFilesForCompare.length === 0) {
      setError("Please select at least two documents for comparison.");
      setComparing(false);
      return;
    }

    try {
      const res = await fetch(`${API_BASE_URL}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, question: comparisonQuery, selected_files: selectedFilesForCompare }),
      });

      if (!res.ok) {
        const detail = await res.json().catch(() => ({}));
        throw new Error(detail.detail || "Unable to generate comparison.");
      }

      const data = await res.json();
      setComparisonResult(data.answer);
      setDocumentContextMessage(data.document_context_message); // Set the document context message
    } catch (err) {
      setError(err.message);
    } finally {
      setComparing(false);
    }
  };

  const handleExtractTimeline = async (event) => {
    event.preventDefault();
    if (selectedFilesForTimeline.length === 0) {
      setTimelineErrorMessage("Please select at least one document for timeline extraction.");
      return;
    }

    setTimelineErrorMessage(""); // Clear previous timeline error if files are valid

    setExtractingTimeline(true);
    setError(""); // Clear global error, if any, when starting new operation
    setTimelineResults(null);

    try {
      const res = await fetch(`${API_BASE_URL}/timeline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, file_names: selectedFilesForTimeline }), // Pass array of file names
      });

      if (!res.ok) {
        const detail = await res.json().catch(() => ({}));
        throw new Error(detail.detail || "Timeline extraction failed.");
      }

      const data = await res.json();
      setTimelineResults(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setExtractingTimeline(false);
    }
  };

  const handleDetectDuplicates = async (event) => {
    event.preventDefault();
    if (selectedFilesForDuplicates.length === 0) {
      setError("Please select at least one document for duplicate detection.");
      return;
    }

    setDetectingDuplicates(true);
    setError("");
    setDuplicateResults(null); // This will store aggregated results
    // For now, if we\`re processing multiple, we won\`t directly set processedPdfBytes
    // for a single download, but rather let `duplicateReports` handle individual files.
    // setProcessedPdfBytes(null);
    // setShowExportOptions(false);

    try {
      const res = await fetch(`${API_BASE_URL}/detect_duplicates`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, file_names: selectedFilesForDuplicates }), // Pass array
      });

      if (!res.ok) {
        const detail = await res.json().catch(() => ({}));
        throw new Error(detail.detail || "Duplicate detection failed.");
      }

      const data = await res.json();
      setDuplicateReports(data); // Store the list of reports
      // No longer handling single processed PDF bytes here as it\`s a multi-file operation now
    } catch (err) {
      setError(err.message);
    } finally {
      setDetectingDuplicates(false);
    }
  };

  const handleSummarizeFeature = async (event) => {
    event.preventDefault(); // Ensure form submission is prevented if this is called from a form

    if (selectedFilesForSummarization.length === 0) {
      setError("Please select at least one document to summarize.");
      return;
    }

    setSummarizing(true);
    setError("");
    setSummarizationResults(null); // Clear previous summaries
    setSummarizationMessage("");

    try {
      const res = await fetch(`${API_BASE_URL}/summarize_file`, { // Use the new endpoint
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, file_names: selectedFilesForSummarization }), // Pass array
      });

      if (!res.ok) {
        const detail = await res.json().catch(() => ({}));
        throw new Error(detail.detail || "Document summarization failed.");
      }

      const data = await res.json();
      setSummarizationResults(data.summaries); // Expecting an array of summaries
      setSummarizationMessage(data.message);
    } catch (err) {
      setError(err.message);
      setSummarizationMessage(""); // Clear message on error
    } finally {
      setSummarizing(false);
    }
  };

  const handleKgGeneration = async (event) => {
    event.preventDefault();
    if (selectedFilesForKg.length === 0) {
      setKgErrorMessage("Please select at least one document for knowledge graph generation.");
      return;
    }

    setGeneratingKg(true);
    setError("");
    setKgErrorMessage("");
    setKgResults(null);

    try {
      const res = await fetch(`${API_BASE_URL}/knowledge_graph`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: sessionId,
          file_names: selectedFilesForKg, // Pass array
          extraction_method: kgExtractionMethod,
          merge_documents: kgMergeDocuments,
        }),
      });

      if (!res.ok) {
        const detail = await res.json().catch(() => ({}));
        throw new Error(detail.detail || "Knowledge graph generation failed.");
      }

      const data = await res.json();
      setKgResults(data.graph_data);
    } catch (err) {
      setError(err.message);
      setKgErrorMessage(err.message);
    } finally {
      setGeneratingKg(false);
    }
  };
  
  const handleExport = (data, filename, type) => {
    let blob;
    let finalFilename = filename;

    switch (type) {
      case "txt":
        blob = new Blob([data], { type: "text/plain;charset=utf-8" });
        finalFilename += ".txt";
        break;
      case "json":
        blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
        finalFilename += ".json";
        break;
      case "csv": // Assuming data is an array of objects for CSV conversion
        const headers = Object.keys(data[0] || {}).join(",");
        const rows = data.map(item => Object.values(item).map(value => `"${String(value).replace(/"/g, "")}"`).join(","));
        const csvContent = [headers, ...rows].join("\n");
        blob = new Blob([csvContent], { type: "text/csv;charset=utf-8" });
        finalFilename += ".csv";
        break;
      default:
        console.error("Unsupported export type:", type);
        return;
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = finalFilename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadFiles = async (event) => {
    event.preventDefault();
    if (selectedFilesForDownload.length === 0) {
      setError("Please select at least one file to download.");
      return;
    }

    if (!sessionId) {
      setError("Upload and process documents first to enable download.");
      return;
    }

    setDownloading(true);
    setError("");

    try {
      // Download files one by one (backend supports one file at a time)
      for (const fileName of selectedFilesForDownload) {
        try {
          const res = await fetch(`${API_BASE_URL}/download_file`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ 
              session_id: sessionId, 
              file_names: [fileName],
              format: downloadFormat 
            }),
          });

          if (!res.ok) {
            const detail = await res.json().catch(() => ({}));
            throw new Error(detail.detail || `Failed to download ${fileName}`);
          }

          // Get the blob and download it
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          const contentDisposition = res.headers.get("Content-Disposition");
          let downloadName = fileName;
          if (contentDisposition) {
            const matches = contentDisposition.match(/filename="(.+)"/);
            if (matches) {
              downloadName = matches[1];
            }
          } else {
            // Fallback: change extension to target format
            const nameWithoutExt = fileName.substring(0, fileName.lastIndexOf(".")) || fileName;
            downloadName = `${nameWithoutExt}.${downloadFormat}`;
          }
          a.download = downloadName;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);

          // Small delay between downloads to avoid overwhelming the browser
          await new Promise(resolve => setTimeout(resolve, 500));
        } catch (err) {
          console.error(`Error downloading ${fileName}:`, err);
          setError(`Failed to download ${fileName}: ${err.message}`);
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setDownloading(false);
    }
  };


  // Render functions for each feature
  const renderUploadSection = () => (
    <form className="card upload-section">
      <h2>Upload & Process Documents</h2>
      <input
        type="file"
        multiple
        onChange={handleFileChange}
        accept=".pdf,.docx,.txt,.csv,.xlsx,.png,.jpg,.jpeg,.pptx,.html,.rtf"
        className="file-input"
        id="file-upload"
        disabled={processing}
      />
      <label htmlFor="file-upload" className="upload-btn" disabled={processing}>
        {processing ? (
          <>
            <span className="loading"></span> Uploading & Processing...
          </>
        ) : (
          "Upload Documents"
        )}
      </label>
      {files.length > 0 && (
        <div className="files-list-container">
          <div className="files-list-header">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z" stroke="currentColor" strokeWidth="2" fill="none"/>
              <path d="M14 2v6h6" stroke="currentColor" strokeWidth="2" fill="none"/>
            </svg>
            <h3>Uploaded Documents ({files.length} {files.length === 1 ? "file" : "files"})</h3>
          </div>
          <div className="files-grid">
            {files.map((file, index) => (
              <div key={index} className="file-item-card">
                <div className="file-item-icon">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z" stroke="currentColor" strokeWidth="2" fill="none"/>
                    <path d="M14 2v6h6" stroke="currentColor" strokeWidth="2" fill="none"/>
                  </svg>
                </div>
                <div className="file-item-info">
                  <span className="file-item-name" title={file.name}>{file.name}</span>
                  <span className="file-item-size">{file.size ? `${(file.size / 1024).toFixed(2)} KB` : "N/A"}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {message && (
        <div className="success-message-enhanced">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M9 11l3 3L22 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
          </svg>
          <span>{message}</span>
        </div>
      )}
      {warnings.length > 0 && (
        <div className="warnings-container">
          {warnings.map((w, index) => (
            <div key={index} className="warning-message-enhanced">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}
      {error && (
        <div className="error-message-enhanced">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" fill="none"/>
            <path d="M12 8v4m0 4h.01" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
          </svg>
          <span>{error}</span>
        </div>
      )}
    </form>
  );

  // Reusable compact upload component for all features
  const renderCompactUpload = () => (
    <div className="compact-upload-section">
      <input
        type="file"
        multiple
        onChange={handleFileChange}
        accept=".pdf,.docx,.txt,.csv,.xlsx,.png,.jpg,.jpeg,.pptx,.html,.rtf"
        className="file-input"
        id={`file-upload-compact-${activeFeature}`}
        disabled={processing}
        style={{ display: "none" }}
      />
      <label htmlFor={`file-upload-compact-${activeFeature}`} className="compact-upload-btn" disabled={processing}>
        {processing ? (
          <>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M17 8l-5-5-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M12 3v12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            <span className="loading"></span> Processing...
          </>
        ) : (
          <>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M17 8l-5-5-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M12 3v12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            Upload Documents
          </>
        )}
      </label>
      {files.length > 0 && (
        <span className="upload-count-badge">{files.length} {files.length === 1 ? "file" : "files"}</span>
      )}
    </div>
  );

  // Show authentication page if not authenticated
  if (!isAuthenticated) {
    return <Auth onLogin={handleLogin} />;
  }

  return (
    <div className="app-container">
      {/* Sidebar */}
      <aside className="sidebar">
        <div className="sidebar-header">
          <h1>Document Processor</h1>
          <div>
            <div className={`status-indicator ${health?.google_api_key ? "ok" : "warn"}`} title={health?.google_api_key ? "Google API Key is active" : "Google API Key is missing or invalid"}>
              {health?.google_api_key ? "✅" : "⚠️"}
            </div>
            <button
              onClick={handleLogout}
              className="logout-btn"
              title="Logout"
              style={{
                background: "rgba(255, 255, 255, 0.2)",
                border: "none",
                borderRadius: "8px",
                padding: "0.5rem 1rem",
                cursor: "pointer",
                color: "white",
                fontSize: "0.85rem",
                fontWeight: "600",
                transition: "all 0.3s ease"
              }}
              onMouseEnter={(e) => e.target.style.background = "rgba(255, 255, 255, 0.3)"}
              onMouseLeave={(e) => e.target.style.background = "rgba(255, 255, 255, 0.2)"}
            >
              Logout
            </button>
          </div>
        </div>
        <nav className="sidebar-nav">
          <button
            className={`sidebar-item ${activeFeature === "upload" ? "active" : ""}`}
            onClick={() => setActiveFeature("upload")}
          >
            📤 Upload Documents
          </button>
          <button
            className={`sidebar-item ${activeFeature === "ask" ? "active" : ""}`}
            onClick={() => setActiveFeature("ask")}
            disabled={!sessionId}
          >
            ❓ Ask Questions
          </button>
          <button
            className={`sidebar-item ${activeFeature === "compare" ? "active" : ""}`}
            onClick={() => setActiveFeature("compare")}
            disabled={!sessionId}
          >
            🔄 Compare Documents
          </button>
          <button
            className={`sidebar-item ${activeFeature === "duplicates" ? "active" : ""}`}
            onClick={() => setActiveFeature("duplicates")}
            disabled={!sessionId}
          >
            🔍 Detect Duplicates
          </button>
          <button
            className={`sidebar-item ${activeFeature === "timeline" ? "active" : ""}`}
            onClick={() => setActiveFeature("timeline")}
            disabled={!sessionId}
          >
            📅 Timeline Extraction
          </button>
          <button
            className={`sidebar-item ${activeFeature === "summarize" ? "active" : ""}`}
            onClick={() => setActiveFeature("summarize")}
            disabled={!sessionId}
          >
            📝 Summarization
          </button>
          <button
            className={`sidebar-item ${activeFeature === "knowledgegraph" ? "active" : ""}`}
            onClick={() => setActiveFeature("knowledgegraph")}
            disabled={!sessionId}
          >
            🕸️ Knowledge Graph
          </button>
          <button
            className={`sidebar-item ${activeFeature === "download" ? "active" : ""}`}
            onClick={() => setActiveFeature("download")}
            disabled={!sessionId}
          >
            💾 Download & Convert
          </button>
        </nav>
      </aside>

      {/* Main Workspace */}
      <main className="workspace">
        <div className="workspace-content">
          {activeFeature === "upload" && (
            <div className="workspace-header">
              <h2>Welcome to Document Processor</h2>
              <p>Upload and process your documents to get started with AI-powered document analysis</p>
            </div>
          )}

          {activeFeature === "upload" && renderUploadSection()}

          {activeFeature === "ask" && (
      <form className="card" onSubmit={handleAsk}>
        <div className="feature-header-with-upload">
          <div>
            <h2>1. Ask questions</h2>
            {!sessionId && <p>Upload and process documents first to unlock Q&A.</p>}
          </div>
          {renderCompactUpload()}
        </div>
        
        <div className="form-group">
          <label htmlFor="ask-files-select">Select Documents:</label>
          <div className="custom-dropdown-container">
            <div
              className="dropdown-header"
              onClick={() => setShowAskDropdown(!showAskDropdown)}
              style={{
                border: "1px solid #ccc",
                padding: "8px",
                borderRadius: "4px",
                cursor: "pointer",
                backgroundColor: "white",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                minHeight: "38px"
              }}
            >
              {selectedFilesForAsk.length > 0
                ? `${selectedFilesForAsk.length} document(s) selected`
                : "Select Documents"}
              <span style={{ float: "right" }}>{showAskDropdown ? "▲" : "▼"}</span>
            </div>
            {showAskDropdown && (
                <div
              className="dropdown-list"
              style={{
                border: "1px solid #ccc",
                borderRadius: "4px",
                marginTop: "4px",
                backgroundColor: "white",
                width: "100%",
                maxHeight: "200px",
                overflowY: "auto",
                position: "relative", /* Use relative to contain children but stay in flow */
                zIndex: 100
              }}
            >
                {files.length === 0 ? (
                  <div style={{ padding: "8px" }}>No files uploaded</div>
                ) : (
                  <>
                    <div style={{ display: "flex", justifyContent: "space-around", padding: "4px 0", borderBottom: "1px solid #eee" }}>
                      <button
                        type="button"
                        onClick={() => setSelectedFilesForAsk(files.map(f => f.name))}
                        disabled={!sessionId}
                        style={{ border: "none", background: "none", color: "#007bff", cursor: "pointer", fontSize: "0.8em", padding: "4px" }}
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedFilesForAsk([])}
                        disabled={!sessionId}
                        style={{ border: "none", background: "none", color: "#dc3545", cursor: "pointer", fontSize: "0.8em", padding: "4px" }}
                      >
                        Deselect All
                      </button>
                    </div>
                    {files.map((file) => (
                      <label key={`ask-${file.name}`} style={{ display: "flex", alignItems: "center", padding: "8px", borderBottom: "1px solid #eee", cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          value={file.name}
                          checked={selectedFilesForAsk.includes(file.name)}
                          onChange={(e) => {
                            const fileName = e.target.value;
                            if (e.target.checked) {
                              setSelectedFilesForAsk((prev) => [...prev, fileName]);
                            } else {
                              setSelectedFilesForAsk((prev) =>
                                prev.filter((name) => name !== fileName)
                              );
                            }
                          }}
                          disabled={!sessionId}
                          style={{ marginRight: "8px" }}
                        />
                        {file.name}
                      </label>
                    ))}
                  </>
                )}
              </div>
            )}
            {files.length > 0 && selectedFilesForAsk.length === 0 && !showAskDropdown && (
              <p className="info">Please select at least one document.</p>
            )}
          </div>
        </div>

        <textarea
          rows="4"
          placeholder="Ask anything about your uploaded documents..."
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={!sessionId || asking}
          className="qa-input"
        />
        <button type="submit" disabled={!sessionId || asking} className="ask-btn">
          {asking ? (
            <>
              <span className="loading"></span> Thinking...
            </>
          ) : (
            "Ask Questions"
          )}
        </button>
        {answer && (
          <div className="answer-container">
            <div className="answer-header">
              <div className="answer-header-left">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M21 15.46l-5.27-.61-2.52 2.52a15.045 15.045 0 01-6.59-6.59l2.53-2.53L8.54 3H3.03C2.45 13.18 10.82 21.55 21 20.97v-5.51z" stroke="currentColor" strokeWidth="2" fill="none"/>
                </svg>
                <h3>Answer</h3>
              </div>
            </div>
            <div className="answer-content">
              <p>{answer}</p>
            </div>
            {documentContextMessage && (
              <div className="document-context-enhanced">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" fill="currentColor"/>
                </svg>
                <span>{documentContextMessage}</span>
              </div>
            )}
            <div className="export-options-enhanced">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z" stroke="currentColor" strokeWidth="2" fill="none"/>
                <path d="M14 2v6h6" stroke="currentColor" strokeWidth="2" fill="none"/>
                <path d="M16 13H8" stroke="currentColor" strokeWidth="2"/>
                <path d="M16 17H8" stroke="currentColor" strokeWidth="2"/>
                <path d="M10 9H8" stroke="currentColor" strokeWidth="2"/>
              </svg>
              <select
                onChange={(e) => handleExport(answer, "gemini_answer", e.target.value)}
                className="export-select-enhanced"
                value=""
              >
                <option value="" disabled>Export Answer</option>
                <option value="txt">📄 Export as TXT</option>
                <option value="json">📋 Export as JSON</option>
                <option value="csv">📊 Export as CSV</option>
              </select>
            </div>
          </div>
        )}
        </form>
          )}

          {activeFeature === "compare" && (
      <div className="card">
        <div className="feature-header-with-upload">
          <div>
            <h2>Multi-Document Comparison</h2>
          </div>
          {renderCompactUpload()}
        </div>
        {sessionId && files.length >= 2 ? (
          <form onSubmit={handleCompare}>
            <div className="form-group">
              <label htmlFor="compare-files-select">Select Documents to Compare (2 or more):</label>
              <div className="custom-dropdown-container compare-dropdown-container">
                <div
                  className="dropdown-header"
                  onClick={() => setShowCompareDropdown(!showCompareDropdown)}
                  style={{
                    border: "1px solid #ccc",
                    padding: "8px",
                    borderRadius: "4px",
                    cursor: "pointer",
                    backgroundColor: "white",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    minHeight: "38px"
                  }}
                >
                  {selectedFilesForCompare.length > 0
                    ? `${selectedFilesForCompare.length} document(s) selected`
                    : "Select Documents"}
                  <span style={{ float: "right" }}>{showCompareDropdown ? "▲" : "▼"}</span>
                </div>
                {showCompareDropdown && (
                  <div
                    className="dropdown-list"
                    style={{
                      border: "1px solid #ccc",
                      borderRadius: "4px",
                      marginTop: "4px",
                      backgroundColor: "white",
                      position: "relative", /* Use relative to contain children but stay in flow */
                      zIndex: 100,
                      width: "calc(100% - 2px)",
                      maxHeight: "200px",
                      overflowY: "auto"
                    }}
                  >
                    {files.length === 0 ? (
                      <div style={{ padding: "8px" }}>No files uploaded</div>
                    ) : (
                      <>
                        <div style={{ display: "flex", justifyContent: "space-around", padding: "4px 0", borderBottom: "1px solid #eee" }}>
                          <button
                            type="button"
                            onClick={() => setSelectedFilesForCompare(files.map(f => f.name))}
                            disabled={!sessionId}
                            style={{ border: "none", background: "none", color: "#007bff", cursor: "pointer", fontSize: "0.8em", padding: "4px" }}
                          >
                            Select All
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedFilesForCompare([])}
                            disabled={!sessionId}
                            style={{ border: "none", background: "none", color: "#dc3545", cursor: "pointer", fontSize: "0.8em", padding: "4px" }}
                          >
                            Deselect All
                          </button>
                        </div>
                        {files.map((file) => (
                          <label key={`compare-${file.name}`} style={{ display: "flex", alignItems: "center", padding: "8px", borderBottom: "1px solid #eee", cursor: "pointer" }}>
                            <input
                              type="checkbox"
                              value={file.name}
                              checked={selectedFilesForCompare.includes(file.name)}
                              onChange={(e) => {
                                const fileName = e.target.value;
                                if (e.target.checked) {
                                  setSelectedFilesForCompare((prev) => [...prev, fileName]);
                                } else {
                                  setSelectedFilesForCompare((prev) =>
                                    prev.filter((name) => name !== fileName)
                                  );
                                }
                              }}
                              disabled={!sessionId}
                              style={{ marginRight: "8px" }}
                            />
                            {file.name}
                          </label>
                        ))}
                      </>
                    )}
                  </div>
                )}
                {files.length > 0 && selectedFilesForCompare.length < 2 && !showCompareDropdown && (
                  <p className="info">Please select at least 2 files for comparison.</p>
                )}
              </div>
            </div>

            <textarea
              rows="4"
              placeholder="Enter your comparison query (e.g., \`Compare the main findings of all documents\`, \`What are the similarities and differences between document A and document B regarding X?\)"
              value={comparisonQuery}
              onChange={(e) => setComparisonQuery(e.target.value)}
              disabled={!sessionId || comparing || selectedFilesForCompare.length < 2}
              className="qa-input"
            />
            <button type="submit" disabled={!sessionId || comparing || selectedFilesForCompare.length < 2} className="compare-btn">
              {comparing ? (
                <>
                  <span className="loading"></span> Comparing...
                </>
              ) : (
                "Compare Documents"
              )}
            </button>
            {comparisonResult && (
              <div className="comparison-result-container">
                <div className="result-header">
                  <div className="result-header-left">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path d="M9 11l3 3L22 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
                      <path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
                    </svg>
                    <h3>Comparison Result</h3>
                  </div>
                </div>
                <div className="result-content">
                  <p>{comparisonResult}</p>
                </div>
                {documentContextMessage && (
                  <div className="document-context-enhanced">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" fill="currentColor"/>
                    </svg>
                    <span>{documentContextMessage}</span>
                  </div>
                )}
                <div className="export-options-enhanced">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z" stroke="currentColor" strokeWidth="2" fill="none"/>
                    <path d="M14 2v6h6" stroke="currentColor" strokeWidth="2" fill="none"/>
                  </svg>
                  <select
                    onChange={(e) => handleExport(comparisonResult, "comparison_result", e.target.value)}
                    className="export-select-enhanced"
                    value=""
                  >
                    <option value="" disabled>Export Result</option>
                    <option value="txt">📄 Export as TXT</option>
                    <option value="json">📋 Export as JSON</option>
                    <option value="csv">📊 Export as CSV</option>
                  </select>
                </div>
              </div>
            )}
          </form>
        ) : (
          <p className="card-info">Upload 2 or more documents and process them to enable multi-document comparison.</p>
        )}
      </div>
          )}

          {activeFeature === "duplicates" && (
      <div className="card">
        <div className="feature-header-with-upload">
          <div>
            <h2>Duplicate Content Detection and Removal</h2>
            <p>Select documents to check for duplicate content within them.</p>
          </div>
          {renderCompactUpload()}
        </div>
        <div className="custom-dropdown-container duplicate-dropdown-container">
          <div
            className="dropdown-header"
            onClick={() => setShowDuplicateDropdown(!showDuplicateDropdown)}
            style={{
              border: "1px solid #ccc",
              padding: "8px",
              borderRadius: "4px",
              cursor: "pointer",
              backgroundColor: "white",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              minHeight: "38px"
            }}
          >
            {selectedFilesForDuplicates.length > 0
              ? `${selectedFilesForDuplicates.length} document(s) selected`
              : "Select Documents"}
            <span style={{ float: "right" }}>{showDuplicateDropdown ? "▲" : "▼"}</span>
          </div>
          {showDuplicateDropdown && (
            <div
              className="dropdown-list"
              style={{
                border: "1px solid #ccc",
                borderRadius: "4px",
                marginTop: "4px",
                backgroundColor: "white",
                width: "100%",
                maxHeight: "200px",
                overflowY: "auto",
                position: "relative", /* Use relative to contain children but stay in flow */
                zIndex: 100
              }}
            >
              {files.length === 0 ? (
                <div style={{ padding: "8px" }}>No files uploaded</div>
              ) : (
                <>
                  <div style={{ display: "flex", justifyContent: "space-around", padding: "4px 0", borderBottom: "1px solid #eee" }}>
                    <button
                      type="button"
                      onClick={() => setSelectedFilesForDuplicates(files.map(f => f.name))}
                      disabled={!sessionId}
                      style={{ border: "none", background: "none", color: "#007bff", cursor: "pointer", fontSize: "0.8em", padding: "4px" }}
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedFilesForDuplicates([])}
                      disabled={!sessionId}
                      style={{ border: "none", background: "none", color: "#dc3545", cursor: "pointer", fontSize: "0.8em", padding: "4px" }}
                    >
                      Deselect All
                    </button>
                  </div>
                  {files.map((file) => (
                    <label key={`duplicate-${file.name}`} style={{ display: "flex", alignItems: "center", padding: "8px", borderBottom: "1px solid #eee", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        value={file.name}
                        checked={selectedFilesForDuplicates.includes(file.name)}
                        onChange={(e) => {
                          const fileName = e.target.value;
                          if (e.target.checked) {
                            setSelectedFilesForDuplicates((prev) => [...prev, fileName]);
                          } else {
                            setSelectedFilesForDuplicates((prev) =>
                              prev.filter((name) => name !== fileName)
                            );
                          }
                        }}
                        disabled={!sessionId}
                        style={{ marginRight: "8px" }}
                      />
                      {file.name}
                    </label>
                  ))}
                </>
              )}
            </div>
          )}
          {files.length > 0 && selectedFilesForDuplicates.length === 0 && !showDuplicateDropdown && (
            <p className="info">Select at least one document.</p>
          )}
        </div>
        <button
          onClick={handleDetectDuplicates}
          disabled={selectedFilesForDuplicates.length === 0 || detectingDuplicates || !sessionId}
          className="scan-btn"
        >
          {detectingDuplicates ? (
            <>
              <span className="loading"></span> Detecting Duplicates...
            </>
          ) : (
            "Detect Duplicates"
          )}
        </button>

        {duplicateReports && duplicateReports.reports && duplicateReports.reports.length > 0 && (
          <div className="duplicate-results-container">
            <div className="results-header">
              <div className="results-header-left">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M9 11l3 3L22 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
                  <path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
                </svg>
                <h3>Duplicate Detection Reports</h3>
              </div>
              <span className="results-count">{duplicateReports.message}</span>
            </div>
            {duplicateReports.reports.map((report) => (
              <div key={report.file_name} className="duplicate-report-card">
                <div className="report-header">
                  <div className="report-header-left">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z" stroke="currentColor" strokeWidth="2" fill="none"/>
                      <path d="M14 2v6h6" stroke="currentColor" strokeWidth="2" fill="none"/>
                    </svg>
                    <h4>{report.file_name}</h4>
                  </div>
                </div>
                <div className="report-stats">
                  <div className="stat-card">
                    <div className="stat-icon">📄</div>
                    <div className="stat-info">
                      <span className="stat-label">Total {report.file_type === "pdf" ? "Pages" : "Chunks"}</span>
                      <span className="stat-value">{report.total_units}</span>
                    </div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-icon">✓</div>
                    <div className="stat-info">
                      <span className="stat-label">Unique {report.file_type === "pdf" ? "Pages" : "Chunks"}</span>
                      <span className="stat-value">{report.unique_units}</span>
                    </div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-icon">⚠️</div>
                    <div className="stat-info">
                      <span className="stat-label">Duplicate {report.file_type === "pdf" ? "Pages" : "Chunks"}</span>
                      <span className="stat-value">{report.duplicate_units}</span>
                    </div>
                  </div>
                  <div className="stat-card highlight">
                    <div className="stat-icon">📊</div>
                    <div className="stat-info">
                      <span className="stat-label">Duplicate Percentage</span>
                      <span className="stat-value">{report.duplicate_percentage?.toFixed(2)}%</span>
                    </div>
                  </div>
                </div>

                {report.duplicates_found ? (
                  report.file_type === "pdf" ? (
                    <>
                      <div className="duplicate-alert">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                          <path d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                        <span>Semantic duplicates found!</span>
                      </div>
                      <div className="duplicate-details">
                        <h5>📋 Detailed Duplicate Pages</h5>
                        <div className="duplicate-list">
                          {Object.entries(report.duplicate_map).map(([original, duplicates]) => (
                            <div key={`${report.file_name}-page-${original}`} className="duplicate-item">
                              <span className="duplicate-original">Page {original}</span>
                              <span className="duplicate-arrow">→</span>
                              <span className="duplicate-targets">Duplicated by: {duplicates.join(", ")}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      {report.processed_file_content && (
                        <button
                          onClick={() => {
                            const blob = new Blob([new Uint8Array(report.processed_file_content.split("").map(char => char.charCodeAt(0)))], { type: "application/pdf" });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement("a");
                            a.href = url;
                            a.download = `no_duplicates_${report.file_name}`;
                            document.body.appendChild(a);
                            a.click();
                            document.body.removeChild(a);
                            URL.revokeObjectURL(url);
                          }}
                          className="download-clean-btn"
                        >
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                            <path d="M7 10l5 5 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                            <path d="M12 15V3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                          </svg>
                          Download PDF without Duplicates
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="duplicate-alert">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                          <path d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                        <span>Semantic duplicate content chunks found!</span>
                      </div>
                      <div className="duplicate-details">
                        <h5>📋 Detailed Duplicate Chunks</h5>
                        <div className="duplicate-list">
                          {Object.entries(report.duplicate_map).map(([original, duplicates]) => (
                            <div key={`${report.file_name}-chunk-${original}`} className="duplicate-item">
                              <span className="duplicate-original">Chunk {original}</span>
                              <span className="duplicate-arrow">→</span>
                              <span className="duplicate-targets">Duplicated by: {duplicates.join(", ")}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="info-box">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" fill="currentColor"/>
                        </svg>
                        <span>For non-PDFs, removal and export of duplicate content in the original format is not directly supported by this tool.</span>
                      </div>
                      {report.duplicate_map && Object.keys(report.duplicate_map).length > 0 && (
                        <div className="export-options-enhanced">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z" stroke="currentColor" strokeWidth="2" fill="none"/>
                            <path d="M14 2v6h6" stroke="currentColor" strokeWidth="2" fill="none"/>
                          </svg>
                          <select
                            onChange={(e) => handleExport(report.duplicate_map, `duplicate_report_${report.file_name}`, e.target.value)}
                            className="export-select-enhanced"
                            value=""
                          >
                            <option value="" disabled>Export Report</option>
                            <option value="json">📋 Export as JSON</option>
                            <option value="csv">📊 Export as CSV</option>
                          </select>
                        </div>
                      )}
                    </>
                  )
                ) : (
                  <div className="no-duplicates-message">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path d="M9 11l3 3L22 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                      <path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
                    </svg>
                    <span>No semantic duplicates found in {report.file_name}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        {(!sessionId || files.length === 0) && (
          <p className="card-info">Upload at least one document and process it to enable duplicate content detection.</p>
        )}
      </div>
          )}

          {activeFeature === "timeline" && (
      <div className="card">
        <div className="feature-header-with-upload">
          <div>
            <h2>Document Timeline Extraction</h2>
            <p>Select documents from your uploaded files to extract a chronological timeline of events.</p>
          </div>
          {renderCompactUpload()}
        </div>
        <div className="custom-dropdown-container timeline-dropdown-container">
          <div
            className="dropdown-header"
            onClick={() => setShowTimelineDropdown(!showTimelineDropdown)}
            style={{
              border: "1px solid #ccc",
              padding: "8px",
              borderRadius: "4px",
              cursor: "pointer",
              backgroundColor: "white",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              minHeight: "38px"
            }}
          >
            {selectedFilesForTimeline.length > 0
              ? `${selectedFilesForTimeline.length} document(s) selected`
              : "Select Documents"}
            <span style={{ float: "right" }}>{showTimelineDropdown ? "▲" : "▼"}</span>
          </div>
          {showTimelineDropdown && (
            <div
              className="dropdown-list"
              style={{
                border: "1px solid #ccc",
                borderRadius: "4px",
                marginTop: "4px",
                backgroundColor: "white",
                width: "100%",
                maxHeight: "200px",
                overflowY: "auto",
                position: "relative", /* Use relative to contain children but stay in flow */
                zIndex: 100
              }}
            >
              {files.length === 0 ? (
                <div style={{ padding: "8px" }}>No files uploaded</div>
              ) : (
                <>
                  <div style={{ display: "flex", justifyContent: "space-around", padding: "4px 0", borderBottom: "1px solid #eee" }}>
                    <button
                      type="button"
                      onClick={() => setSelectedFilesForTimeline(files.map(f => f.name))}
                      disabled={!sessionId}
                      style={{ border: "none", background: "none", color: "#007bff", cursor: "pointer", fontSize: "0.8em", padding: "4px" }}
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedFilesForTimeline([])}
                      disabled={!sessionId}
                      style={{ border: "none", background: "none", color: "#dc3545", cursor: "pointer", fontSize: "0.8em", padding: "4px" }}
                    >
                      Deselect All
                    </button>
                  </div>
                  {files.map((file) => (
                    <label key={`timeline-${file.name}`} style={{ display: "flex", alignItems: "center", padding: "8px", borderBottom: "1px solid #eee", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        value={file.name}
                        checked={selectedFilesForTimeline.includes(file.name)}
                        onChange={(e) => {
                          const fileName = e.target.value;
                          if (e.target.checked) {
                            setSelectedFilesForTimeline((prev) => [...prev, fileName]);
                          } else {
                            setSelectedFilesForTimeline((prev) =>
                              prev.filter((name) => name !== fileName)
                            );
                          }
                        }}
                        disabled={!sessionId}
                        style={{ marginRight: "8px" }}
                      />
                      {file.name}
                    </label>
                  ))}
                </>
              )}
            </div>
          )}
          {files.length > 0 && selectedFilesForTimeline.length === 0 && !showTimelineDropdown && (
            <p className="info">Select at least one document.</p>
          )}
        </div>
        <button
          type="button"
          onClick={handleExtractTimeline}
          disabled={selectedFilesForTimeline.length === 0 || extractingTimeline || !sessionId}
          className="generate-timeline-btn"
        >
          {extractingTimeline ? (
            <>
              <span className="loading"></span> Extracting Timeline...
            </>
          ) : (
            "Extract Timeline"
          )}
        </button>

        {timelineResults && timelineResults.timeline.length > 0 && (
          <div className="timeline-display-container">
            <div className="timeline-header">
              <div className="timeline-header-left">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" fill="none"/>
                  <path d="M12 6v6l4 2" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                </svg>
                <h3>Extracted Timeline</h3>
              </div>
              <span className="timeline-count">{timelineResults.message}</span>
            </div>
            <div className="timeline-container-enhanced">
              {timelineResults.timeline.map((event, index) => (
                <div key={index} className="timeline-item-enhanced">
                  <div className="timeline-marker">
                    <div className="timeline-dot"></div>
                    {index < timelineResults.timeline.length - 1 && <div className="timeline-line"></div>}
                  </div>
                  <div className="timeline-content">
                    <div className="timeline-date-enhanced">{event.date}</div>
                    <div className="timeline-event-enhanced">
                      {event.event}
                      <span className="timeline-page-badge">Page {event.page}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="export-options-enhanced">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z" stroke="currentColor" strokeWidth="2" fill="none"/>
                <path d="M14 2v6h6" stroke="currentColor" strokeWidth="2" fill="none"/>
              </svg>
              <select
                onChange={(e) => handleExport(timelineResults.timeline, `timeline_combined`, e.target.value)}
                className="export-select-enhanced"
                value=""
              >
                <option value="" disabled>Export Timeline</option>
                <option value="json">📋 Export as JSON</option>
                <option value="csv">📊 Export as CSV</option>
              </select>
            </div>
          </div>
        )}
        {timelineResults && timelineResults.timeline.length === 0 && (
          <p className="info">{timelineResults.message}</p>
        )}
        {timelineErrorMessage && <div className="error active">{timelineErrorMessage}</div>}
        {(!sessionId || files.length === 0) && (
          <p className="card-info">Upload at least one document and process it to enable timeline extraction.</p>
        )}
      </div>
          )}

          {activeFeature === "summarize" && (
      <div className="card">
        <div className="feature-header-with-upload">
          <div>
            <h2>Document Summarization</h2>
            <p>Select documents from your uploaded files to get concise summaries using the Gemini model.</p>
          </div>
          {renderCompactUpload()}
        </div>
        <div className="custom-dropdown-container summarization-dropdown-container">
          <div
            className="dropdown-header"
            onClick={() => setShowSummarizationDropdown(!showSummarizationDropdown)}
            style={{
              border: "1px solid #ccc",
              padding: "8px",
              borderRadius: "4px",
              cursor: "pointer",
              backgroundColor: "white",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              minHeight: "38px"
            }}
          >
            {selectedFilesForSummarization.length > 0
              ? `${selectedFilesForSummarization.length} document(s) selected`
              : "Select Documents"}
            <span style={{ float: "right" }}>{showSummarizationDropdown ? "▲" : "▼"}</span>
          </div>
          {showSummarizationDropdown && (
            <div
              className="dropdown-list"
              style={{
                border: "1px solid #ccc",
                borderRadius: "4px",
                marginTop: "4px",
                backgroundColor: "white",
                width: "100%",
                maxHeight: "200px",
                overflowY: "auto",
                position: "relative", /* Use relative to contain children but stay in flow */
                zIndex: 100
              }}
            >
              {files.length === 0 ? (
                <div style={{ padding: "8px" }}>No files uploaded</div>
              ) : (
                <>
                  <div style={{ display: "flex", justifyContent: "space-around", padding: "4px 0", borderBottom: "1px solid #eee" }}>
                    <button
                      type="button"
                      onClick={() => setSelectedFilesForSummarization(files.map(f => f.name))}
                      disabled={!sessionId}
                      style={{ border: "none", background: "none", color: "#007bff", cursor: "pointer", fontSize: "0.8em", padding: "4px" }}
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedFilesForSummarization([])}
                      disabled={!sessionId}
                      style={{ border: "none", background: "none", color: "#dc3545", cursor: "pointer", fontSize: "0.8em", padding: "4px" }}
                    >
                      Deselect All
                    </button>
                  </div>
                  {files.map((file) => (
                    <label key={`summarize-${file.name}`} style={{ display: "flex", alignItems: "center", padding: "8px", borderBottom: "1px solid #eee", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        value={file.name}
                        checked={selectedFilesForSummarization.includes(file.name)}
                        onChange={(e) => {
                          const fileName = e.target.value;
                          if (e.target.checked) {
                            setSelectedFilesForSummarization((prev) => [...prev, fileName]);
                          } else {
                            setSelectedFilesForSummarization((prev) =>
                              prev.filter((name) => name !== fileName)
                            );
                          }
                        }}
                        disabled={!sessionId}
                        style={{ marginRight: "8px" }}
                      />
                      {file.name}
                    </label>
                  ))}
                </>
              )}
            </div>
          )}
          {files.length > 0 && selectedFilesForSummarization.length === 0 && !showSummarizationDropdown && (
            <p className="info">Please select at least one document.</p>
          )}
        </div>
        <button
          type="button"
          onClick={handleSummarizeFeature}
          disabled={selectedFilesForSummarization.length === 0 || summarizing || !sessionId}
          className="ask-btn"
        >
          {summarizing ? (
            <>
              <span className="loading"></span> Summarizing Document(s)...
            </>
          ) : (
            "Summarize Document(s)"
          )}
        </button>

        {!summarizing && summarizationResults && summarizationResults.length > 0 && (
          <div className="summarization-results-container">
            <div className="results-header">
              <div className="results-header-left">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z" stroke="currentColor" strokeWidth="2" fill="none"/>
                  <path d="M14 2v6h6" stroke="currentColor" strokeWidth="2" fill="none"/>
                  <path d="M16 13H8" stroke="currentColor" strokeWidth="2"/>
                  <path d="M16 17H8" stroke="currentColor" strokeWidth="2"/>
                  <path d="M10 9H8" stroke="currentColor" strokeWidth="2"/>
                </svg>
                <h3>Document Summaries</h3>
              </div>
              <span className="results-count">{summarizationMessage}</span>
            </div>
            {summarizationResults.map((result, index) => (
              <div key={index} className="summary-card">
                <div className="summary-header">
                  <div className="summary-header-left">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z" stroke="currentColor" strokeWidth="2" fill="none"/>
                      <path d="M14 2v6h6" stroke="currentColor" strokeWidth="2" fill="none"/>
                    </svg>
                    <h4>{result.file_name}</h4>
                  </div>
                </div>
                <div className="summary-content">
                  {result.summary ? (
                    <p>{result.summary}</p>
                  ) : (
                    <div className="info-box">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" fill="currentColor"/>
                      </svg>
                      <span>No summary available for this document content. Please try a different document or check content readability.</span>
                    </div>
                  )}
                </div>
                {result.summary && (
                  <div className="export-options-enhanced">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z" stroke="currentColor" strokeWidth="2" fill="none"/>
                      <path d="M14 2v6h6" stroke="currentColor" strokeWidth="2" fill="none"/>
                    </svg>
                    <select
                      onChange={(e) => handleExport(result.summary, `summary_${result.file_name}`, e.target.value)}
                      className="export-select-enhanced"
                      value=""
                    >
                      <option value="" disabled>Export Summary</option>
                      <option value="txt">📄 Export as TXT</option>
                      <option value="json">📋 Export as JSON</option>
                      <option value="csv">📊 Export as CSV</option>
                    </select>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        {summarizationMessage && !summarizing && (!summarizationResults || summarizationResults.length === 0) && (
          <p className="info">{summarizationMessage}</p>
        )}
        {(!sessionId || files.length === 0) && (
          <p className="card-info">Upload at least one document and process it to enable document summarization.</p>
        )}
      </div>
          )}

          {activeFeature === "knowledgegraph" && (
      <div className="card">
        <div className="feature-header-with-upload">
          <div>
            <h2>Knowledge Graph Generation</h2>
            <p>Extract entities and relationships to build a knowledge graph from your selected documents.</p>
          </div>
          {renderCompactUpload()}
        </div>
        <div className="custom-dropdown-container kg-dropdown-container">
          <div
            className="dropdown-header"
            onClick={() => setShowKgDropdown(!showKgDropdown)}
            style={{
              border: "1px solid #ccc",
              padding: "8px",
              borderRadius: "4px",
              cursor: "pointer",
              backgroundColor: "white",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              minHeight: "38px"
            }}
          >
            {selectedFilesForKg.length > 0
              ? `${selectedFilesForKg.length} document(s) selected`
              : "Select Documents"}
            <span style={{ float: "right" }}>{showKgDropdown ? "▲" : "▼"}</span>
          </div>
          {showKgDropdown && (
            <div
              className="dropdown-list"
              style={{
                border: "1px solid #ccc",
                borderRadius: "4px",
                marginTop: "4px",
                backgroundColor: "white",
                width: "100%",
                maxHeight: "200px",
                overflowY: "auto",
                position: "relative", /* Use relative to contain children but stay in flow */
                zIndex: 100
              }}
            >
              {files.length === 0 ? (
                <div style={{ padding: "8px" }}>No files uploaded</div>
              ) : (
                <>
                  <div style={{ display: "flex", justifyContent: "space-around", padding: "4px 0", borderBottom: "1px solid #eee" }}>
                    <button
                      type="button"
                      onClick={() => setSelectedFilesForKg(files.map(f => f.name))}
                      disabled={!sessionId}
                      style={{ border: "none", background: "none", color: "#007bff", cursor: "pointer", fontSize: "0.8em", padding: "4px" }}
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedFilesForKg([])}
                      disabled={!sessionId}
                      style={{ border: "none", background: "none", color: "#dc3545", cursor: "pointer", fontSize: "0.8em", padding: "4px" }}
                    >
                      Deselect All
                    </button>
                  </div>
                  {files.map((file) => (
                    <label key={`kg-${file.name}`} style={{ display: "flex", alignItems: "center", padding: "8px", borderBottom: "1px solid #eee", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        value={file.name}
                        checked={selectedFilesForKg.includes(file.name)}
                        onChange={(e) => {
                          const fileName = e.target.value;
                          if (e.target.checked) {
                            setSelectedFilesForKg((prev) => [...prev, fileName]);
                          } else {
                            setSelectedFilesForKg((prev) =>
                              prev.filter((name) => name !== fileName)
                            );
                          }
                        }}
                        disabled={!sessionId}
                        style={{ marginRight: "8px" }}
                      />
                      {file.name}
                    </label>
                  ))}
                </>
              )}
            </div>
          )}
          {files.length > 0 && selectedFilesForKg.length === 0 && !showKgDropdown && (
            <p className="info">Select at least one document.</p>
          )}
        </div>

        <div className="form-group" style={{ marginTop: "1rem" }}>
          <label>Extraction Method:</label>
          <div className="radio-group">
            <label>
              <input
                type="radio"
                value="spacy"
                checked={kgExtractionMethod === "spacy"}
                onChange={(e) => setKgExtractionMethod(e.target.value)}
                disabled={generatingKg || !sessionId}
              />
              SpaCy (Local)
            </label>
            <label>
              <input
                type="radio"
                value="gemini"
                checked={kgExtractionMethod === "gemini"}
                onChange={(e) => setKgExtractionMethod(e.target.value)}
                disabled={generatingKg || !sessionId}
              />
              Gemini (API)
            </label>
          </div>
        </div>

        <div className="form-group">
          <label>
            <input
              type="checkbox"
              checked={kgMergeDocuments}
              onChange={(e) => setKgMergeDocuments(e.target.checked)}
              disabled={generatingKg || !sessionId || selectedFilesForKg.length < 2}
            />
            Merge graphs from selected documents (requires 2+ documents)
          </label>
        </div>

        <button
          type="button"
          onClick={handleKgGeneration}
          disabled={selectedFilesForKg.length === 0 || generatingKg || !sessionId || (kgMergeDocuments && selectedFilesForKg.length < 2)}
          className="generate-kg-btn"
        >
          {generatingKg ? (
            <>
              <span className="loading"></span> Generating Knowledge Graph...
            </>
          ) : (
            "Generate Knowledge Graph"
          )}
        </button>

        {kgResults && (
          <div className="kg-display-container">
            <div className="kg-header">
              <div className="kg-title-section">
                <h3>🕸️ Knowledge Graph Visualization</h3>
                <p className="kg-subtitle">Interactive network of entities and relationships extracted from your documents</p>
              </div>
            </div>
            {kgResults.documents ? (
              kgResults.documents.map((docGraph, docIndex) => (
                <div key={docIndex} className="kg-document-section">
                  <div className="kg-document-header">
                    <div className="kg-doc-info">
                      <h4>📄 {docGraph.document}</h4>
                      <div className="kg-stats">
                        <div className="kg-stat-item">
                          <span className="kg-stat-label">Nodes</span>
                          <span className="kg-stat-value">{docGraph.nodes.length}</span>
                        </div>
                        <div className="kg-stat-item">
                          <span className="kg-stat-label">Relationships</span>
                          <span className="kg-stat-value">{docGraph.edges.length}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                  <KnowledgeGraphViewer graphData={docGraph} fileName={docGraph.document} />
                </div>
              ))
            ) : (
              <div className="kg-document-section">
                <div className="kg-document-header">
                  <div className="kg-doc-info">
                    <h4>📊 Merged Knowledge Graph</h4>
                    <div className="kg-stats">
                      <div className="kg-stat-item">
                        <span className="kg-stat-label">Total Nodes</span>
                        <span className="kg-stat-value">{kgResults.nodes.length}</span>
                      </div>
                      <div className="kg-stat-item">
                        <span className="kg-stat-label">Total Relationships</span>
                        <span className="kg-stat-value">{kgResults.edges.length}</span>
                      </div>
                    </div>
                  </div>
                </div>
                <KnowledgeGraphViewer graphData={kgResults} fileName={selectedFilesForKg.join("_")} />
              </div>
            )}
          </div>
        )}
        {kgErrorMessage && <div className="error active">{kgErrorMessage}</div>}
        {(!sessionId || files.length === 0) && (
          <p className="card-info">Upload at least one document and process it to enable knowledge graph generation.</p>
        )}
      </div>
          )}

          {activeFeature === "download" && (
      <div className="card">
        <div className="feature-header-with-upload">
          <div>
            <h2>File Download & Conversion</h2>
            <p>Select files and choose a format to download them in a different format.</p>
          </div>
          {renderCompactUpload()}
        </div>
        
        <div className="form-group">
          <label htmlFor="download-files-select">Select Files:</label>
          <div className="custom-dropdown-container download-dropdown-container">
            <div
              className="dropdown-header"
              onClick={() => setShowDownloadDropdown(!showDownloadDropdown)}
              style={{
                border: "1px solid #ccc",
                padding: "8px",
                borderRadius: "4px",
                cursor: "pointer",
                backgroundColor: "white",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                minHeight: "38px"
              }}
            >
              {selectedFilesForDownload.length > 0
                ? `${selectedFilesForDownload.length} file(s) selected`
                : "Select Files"}
              <span style={{ float: "right" }}>{showDownloadDropdown ? "▲" : "▼"}</span>
            </div>
            {showDownloadDropdown && (
              <div
                className="dropdown-list"
                style={{
                  border: "1px solid #ccc",
                  borderRadius: "4px",
                  marginTop: "4px",
                  backgroundColor: "white",
                  width: "100%",
                  maxHeight: "200px",
                  overflowY: "auto",
                  position: "relative",
                  zIndex: 100
                }}
              >
                {files.length === 0 ? (
                  <div style={{ padding: "8px" }}>No files uploaded</div>
                ) : (
                  <>
                    <div style={{ display: "flex", justifyContent: "space-around", padding: "4px 0", borderBottom: "1px solid #eee" }}>
                      <button
                        type="button"
                        onClick={() => setSelectedFilesForDownload(files.map(f => f.name))}
                        disabled={!sessionId}
                        style={{ border: "none", background: "none", color: "#007bff", cursor: "pointer", fontSize: "0.8em", padding: "4px" }}
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedFilesForDownload([])}
                        disabled={!sessionId}
                        style={{ border: "none", background: "none", color: "#dc3545", cursor: "pointer", fontSize: "0.8em", padding: "4px" }}
                      >
                        Deselect All
                      </button>
                    </div>
                    {files.map((file) => (
                      <label key={`download-${file.name}`} style={{ display: "flex", alignItems: "center", padding: "8px", borderBottom: "1px solid #eee", cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          value={file.name}
                          checked={selectedFilesForDownload.includes(file.name)}
                          onChange={(e) => {
                            const fileName = e.target.value;
                            if (e.target.checked) {
                              setSelectedFilesForDownload((prev) => [...prev, fileName]);
                            } else {
                              setSelectedFilesForDownload((prev) =>
                                prev.filter((name) => name !== fileName)
                              );
                            }
                          }}
                          disabled={!sessionId}
                          style={{ marginRight: "8px" }}
                        />
                        {file.name}
                      </label>
                    ))}
                  </>
                )}
              </div>
            )}
            {files.length > 0 && selectedFilesForDownload.length === 0 && !showDownloadDropdown && (
              <p className="info">Please select at least one file.</p>
            )}
          </div>
        </div>

        <div className="form-group" style={{ marginTop: "1rem" }}>
          <label htmlFor="download-format-select">Download Format:</label>
          <select
            id="download-format-select"
            value={downloadFormat}
            onChange={(e) => setDownloadFormat(e.target.value)}
            disabled={downloading || !sessionId}
            className="text-input"
            style={{ marginTop: "0.5rem" }}
          >
            <option value="pdf">PDF</option>
            <option value="docx">DOCX</option>
            <option value="txt">TXT</option>
            <option value="md">Markdown (MD)</option>
            <option value="html">HTML</option>
            <option value="rtf">RTF</option>
            <option value="odt">ODT</option>
            <option value="csv">CSV</option>
          </select>
        </div>

        <button
          type="button"
          onClick={handleDownloadFiles}
          disabled={selectedFilesForDownload.length === 0 || downloading || !sessionId}
          className="ask-btn"
        >
          {downloading ? (
            <>
              <span className="loading"></span> Downloading...
            </>
          ) : (
            "Download Files"
          )}
        </button>

        {(!sessionId || files.length === 0) && (
          <p className="card-info">Upload at least one document and process it to enable file download and conversion.</p>
        )}
      </div>
          )}

        </div>
      </main>
    </div>
  );
}

// KnowledgeGraphViewer component moved directly into App.jsx
const KnowledgeGraphViewer = ({ graphData, fileName }) => {
  const visJsContainer = useRef(null);
  const [network, setNetwork] = useState(null);
  const [selectedNode, setSelectedNode] = useState(null);
  const [selectedEdge, setSelectedEdge] = useState(null);
  const [nodeTypes, setNodeTypes] = useState(new Set());

  // Effect to create the network whenever graphData changes
  useEffect(() => {
    console.log("KnowledgeGraphViewer useEffect for network creation triggered.");
    console.log("visJsContainer.current:", visJsContainer.current);
    console.log("graphData:", graphData);
    console.log("Network (directly imported):", Network); // Use the imported Network

    if (visJsContainer.current && graphData && Network) { // Check Network is available
      // Collect unique node types for legend
      const types = new Set();
      graphData.nodes.forEach(node => {
        if (node.type) types.add(node.type);
      });
      setNodeTypes(types);

      // Color mapping for different node types
      const typeColors = {
        "PERSON": { background: "#3b82f6", border: "#1e40af" },
        "ORGANIZATION": { background: "#8b5cf6", border: "#6d28d9" },
        "LOCATION": { background: "#10b981", border: "#047857" },
        "EVENT": { background: "#f59e0b", border: "#d97706" },
        "DATE": { background: "#ef4444", border: "#dc2626" },
        "MONEY": { background: "#14b8a6", border: "#0d9488" },
        "PERCENT": { background: "#06b6d4", border: "#0891b2" },
        "DEFAULT": { background: "#6366f1", border: "#4f46e5" }
      };

      const nodes = graphData.nodes.map(node => {
        const nodeType = node.type || "DEFAULT";
        const colors = typeColors[nodeType] || typeColors["DEFAULT"];
        return {
          id: node.id,
          label: node.label,
          title: `Type: ${node.type || "Unknown"}\nDocument: ${node.document || "N/A"}\nContext: ${node.context || "N/A"}`,
          value: node.size || 20,
          color: colors,
          font: {
            size: 14,
            color: "#1e293b",
            face: "Inter, sans-serif",
            bold: true
          },
          borderWidth: 2,
          shadow: {
            enabled: true,
            color: "rgba(0,0,0,0.2)",
            size: 5,
            x: 2,
            y: 2
          },
          shape: "dot"
        };
      });

      const edges = graphData.edges.map((edge, index) => ({
        id: `edge_${index}_${edge.from}_${edge.to}`,
        from: edge.from,
        to: edge.to,
        label: edge.relation,
        title: `Relation: ${edge.relation}\nDocument: ${edge.document || "N/A"}\nContext: ${edge.context || "N/A"}`,
        font: {
          align: "middle",
          size: 11,
          color: "#64748b",
          face: "Inter, sans-serif",
          background: "rgba(255,255,255,0.9)",
          strokeWidth: 2,
          strokeColor: "#ffffff"
        },
        arrows: {
          to: {
            enabled: true,
            scaleFactor: 1.2,
            type: "arrow"
          }
        },
        color: {
          color: "#94a3b8",
          highlight: "#6366f1",
          hover: "#6366f1",
          opacity: 0.8
        },
        width: 2,
        smooth: {
          enabled: true,
          type: "continuous",
          roundness: 0.5
        },
        shadow: {
          enabled: true,
          color: "rgba(0,0,0,0.1)",
          size: 3
        },
        originalIndex: index
      }));

      const data = { nodes, edges };

      const options = {
        layout: {
          improvedLayout: true,
          randomSeed: 2,
          hierarchical: {
            enabled: false
          }
        },
        nodes: {
          shape: "dot",
          font: {
            size: 14,
            color: "#1e293b",
            face: "Inter, sans-serif",
            bold: true
          },
          borderWidth: 2,
          shadow: {
            enabled: true,
            color: "rgba(0,0,0,0.2)",
            size: 5,
            x: 2,
            y: 2
          },
          chosen: {
            node: function(values, id, selected, hovering) {
              values.size = values.size * 1.2;
              values.borderWidth = 4;
            }
          }
        },
        edges: {
          font: {
            align: "middle",
            size: 11,
            color: "#64748b",
            face: "Inter, sans-serif",
            background: "rgba(255,255,255,0.9)",
            strokeWidth: 2,
            strokeColor: "#ffffff"
          },
          arrows: {
            to: {
              enabled: true,
              scaleFactor: 1.2,
              type: "arrow"
            }
          },
          color: {
            color: "#94a3b8",
            highlight: "#6366f1",
            hover: "#6366f1",
            opacity: 0.8
          },
          width: 2,
          smooth: {
            enabled: true,
            type: "continuous",
            roundness: 0.5
          },
          shadow: {
            enabled: true,
            color: "rgba(0,0,0,0.1)",
            size: 3
          },
          chosen: {
            edge: function(values, id, selected, hovering) {
              values.width = values.width * 1.5;
              values.color.color = "#6366f1";
            }
          }
        },
        physics: {
          enabled: true,
          barnesHut: {
            gravitationalConstant: -2000,
            centralGravity: 0.3,
            springLength: 120,
            springConstant: 0.04,
            damping: 0.09,
            avoidOverlap: 0.8,
          },
          maxVelocity: 50,
          minVelocity: 0.1,
          solver: "barnesHut",
          stabilization: {
            enabled: true,
            iterations: 2000,
            updateInterval: 25,
            fit: true,
          },
        },
        interaction: {
          hover: true,
          hoverConnectedEdges: true,
          selectConnectedEdges: true,
          zoomView: true,
          dragView: true,
          tooltipDelay: 100,
        },
      };

      const newNetwork = new Network(visJsContainer.current, data, options);
      setNetwork(newNetwork);

      // Event handlers
      newNetwork.on("click", function(params) {
        if (params.nodes.length > 0) {
          const nodeId = params.nodes[0];
          const node = graphData.nodes.find(n => n.id === nodeId);
          setSelectedNode(node);
          setSelectedEdge(null);
        } else if (params.edges.length > 0) {
          const edgeId = params.edges[0];
          // Try to extract original index from edge ID
          const match = edgeId.match(/^edge_(\d+)_/);
          if (match) {
            const originalIndex = parseInt(match[1]);
            if (!isNaN(originalIndex) && graphData.edges[originalIndex]) {
              setSelectedEdge(graphData.edges[originalIndex]);
            }
          } else {
            // Fallback: find by from/to nodes
            try {
              const allEdges = newNetwork.body.data.edges.get();
              const clickedEdgeData = allEdges.find(e => e.id === edgeId);
              if (clickedEdgeData && clickedEdgeData.originalIndex !== undefined) {
                setSelectedEdge(graphData.edges[clickedEdgeData.originalIndex]);
              } else if (clickedEdgeData) {
                const edge = graphData.edges.find(e => 
                  e.from === clickedEdgeData.from && e.to === clickedEdgeData.to
                );
                if (edge) setSelectedEdge(edge);
              }
            } catch (e) {
              console.log("Error finding edge:", e);
            }
          }
          setSelectedNode(null);
        } else {
          setSelectedNode(null);
          setSelectedEdge(null);
        }
      });

      // Cleanup function to destroy the network when the component unmounts
      return () => {
        if (newNetwork) {
          newNetwork.destroy();
        }
      };
    }
  }, [graphData]); // Depend only on graphData, Network is imported directly

  const handleExportPng = () => {
    if (network) {
      network.fit();
      network.stabilize(100);
      setTimeout(() => {
        const canvas = visJsContainer.current.getElementsByTagName("canvas")[0];
        if (canvas) {
          const imageData = canvas.toDataURL("image/png");
          const a = document.createElement("a");
          a.href = imageData;
          a.download = `knowledge_graph_${fileName || "export"}.png`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
        }
      }, 200);
    }
  };

  const handleZoomIn = () => {
    if (network) {
      const scale = network.getScale() * 1.2;
      network.moveTo({ scale: scale });
    }
  };

  const handleZoomOut = () => {
    if (network) {
      const scale = network.getScale() * 0.8;
      network.moveTo({ scale: scale });
    }
  };

  const handleFit = () => {
    if (network) {
      network.fit({ animation: true });
    }
  };

  const handleReset = () => {
    if (network) {
      network.fit({ animation: true });
      setSelectedNode(null);
      setSelectedEdge(null);
    }
  };

  // Color mapping for legend
  const typeColors = {
    "PERSON": { background: "#3b82f6", border: "#1e40af", label: "Person" },
    "ORGANIZATION": { background: "#8b5cf6", border: "#6d28d9", label: "Organization" },
    "LOCATION": { background: "#10b981", border: "#047857", label: "Location" },
    "EVENT": { background: "#f59e0b", border: "#d97706", label: "Event" },
    "DATE": { background: "#ef4444", border: "#dc2626", label: "Date" },
    "MONEY": { background: "#14b8a6", border: "#0d9488", label: "Money" },
    "PERCENT": { background: "#06b6d4", border: "#0891b2", label: "Percent" },
  };

  return (
    <div className="kg-viewer-container">
      <div className="kg-controls-panel">
        <div className="kg-controls-left">
          <div className="kg-legend">
            <span className="kg-legend-title">Entity Types:</span>
            <div className="kg-legend-items">
              {Array.from(nodeTypes).map(type => {
                const colorInfo = typeColors[type] || { background: "#6366f1", border: "#4f46e5", label: type };
                return (
                  <div key={type} className="kg-legend-item">
                    <span 
                      className="kg-legend-color" 
                      style={{ 
                        backgroundColor: colorInfo.background, 
                        borderColor: colorInfo.border 
                      }}
                    ></span>
                    <span className="kg-legend-label">{colorInfo.label || type}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <div className="kg-controls-right">
          <button onClick={handleZoomIn} className="kg-control-btn" title="Zoom In">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
            </svg>
          </button>
          <button onClick={handleZoomOut} className="kg-control-btn" title="Zoom Out">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M3 8h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
            </svg>
          </button>
          <button onClick={handleFit} className="kg-control-btn" title="Fit to Screen">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M2 2h12v12H2z" stroke="currentColor" strokeWidth="1.5" fill="none"/>
              <path d="M6 6h4v4H6z" stroke="currentColor" strokeWidth="1.5" fill="none"/>
            </svg>
          </button>
          <button onClick={handleReset} className="kg-control-btn" title="Reset View">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M1 8h14M8 1v14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
              <circle cx="8" cy="8" r="2" stroke="currentColor" strokeWidth="1.5" fill="none"/>
            </svg>
          </button>
          <button onClick={handleExportPng} className="kg-export-btn" title="Export as PNG">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M14 10v2a1 1 0 01-1 1H3a1 1 0 01-1-1v-2M11 5L8 2 5 5M8 2v8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            Export PNG
          </button>
        </div>
      </div>
      <div className="kg-graph-wrapper">
        <div ref={visJsContainer} className="kg-graph-canvas" />
        {(selectedNode || selectedEdge) && (
          <div className="kg-info-panel">
            <div className="kg-info-header">
              <h4>{selectedNode ? "Node Details" : "Relationship Details"}</h4>
              <button onClick={() => { setSelectedNode(null); setSelectedEdge(null); }} className="kg-info-close">×</button>
            </div>
            <div className="kg-info-content">
              {selectedNode && (
                <>
                  <div className="kg-info-row">
                    <span className="kg-info-label">Label:</span>
                    <span className="kg-info-value">{selectedNode.label}</span>
                  </div>
                  {selectedNode.type && (
                    <div className="kg-info-row">
                      <span className="kg-info-label">Type:</span>
                      <span className="kg-info-value">{selectedNode.type}</span>
                    </div>
                  )}
                  {selectedNode.document && (
                    <div className="kg-info-row">
                      <span className="kg-info-label">Document:</span>
                      <span className="kg-info-value">{selectedNode.document}</span>
                    </div>
                  )}
                  {selectedNode.context && (
                    <div className="kg-info-row">
                      <span className="kg-info-label">Context:</span>
                      <span className="kg-info-value">{selectedNode.context}</span>
                    </div>
                  )}
                </>
              )}
              {selectedEdge && (
                <>
                  <div className="kg-info-row">
                    <span className="kg-info-label">Relation:</span>
                    <span className="kg-info-value">{selectedEdge.relation}</span>
                  </div>
                  {selectedEdge.document && (
                    <div className="kg-info-row">
                      <span className="kg-info-label">Document:</span>
                      <span className="kg-info-value">{selectedEdge.document}</span>
                    </div>
                  )}
                  {selectedEdge.context && (
                    <div className="kg-info-row">
                      <span className="kg-info-label">Context:</span>
                      <span className="kg-info-value">{selectedEdge.context}</span>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
