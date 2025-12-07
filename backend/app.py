import io
import os
import tempfile
import time
from typing import Dict, List, Any, Tuple
import faiss # Import faiss
import uuid

import docx2txt
import numpy as np
import pandas as pd
import pytesseract
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from langchain_core.output_parsers import StrOutputParser
from langchain_core.prompts import PromptTemplate
from langchain_core.runnables import RunnablePassthrough
from langchain_google_genai import ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings
from google.api_core import exceptions as google_exceptions
from langchain_text_splitters import RecursiveCharacterTextSplitter
from PIL import Image
from datetime import datetime # Import for date parsing and sorting
from pydantic import BaseModel
from pypdf import PdfReader, PdfWriter # Import PdfWriter
from dotenv import load_dotenv, find_dotenv # Import find_dotenv
from langchain_core.documents import Document # Import Document
from sklearn.metrics.pairwise import cosine_similarity # Import cosine_similarity for semantic comparison
import io # Import io to handle binary streams
import datefinder # Import datefinder for date extraction
import re # Import re for regular expressions to find sentences
import camelot # For PDF table extraction
from openai import OpenAI # For Gemini API (re-adding this to fix import error)
import mimetypes # Import mimetypes to guess file types
from pptx import Presentation # Import for PPTX files
from bs4 import BeautifulSoup # Import for HTML files
from striprtf.striprtf import rtf_to_text # Import for RTF files
from typing import Optional # Import Optional for type hinting
import shutil # Added for file operations from test.py snippet
import tempfile # Added for temporary file creation from test.py snippet
import docx # Added for docx processing from test.py snippet
# PyPDF2 import removed - using pypdf instead (imported on line 23)
from fastapi.responses import FileResponse, StreamingResponse
from starlette.background import BackgroundTask # Import BackgroundTask for file cleanup
import networkx as nx
import requests
import re
from collections import defaultdict
import json
# At the top, after other imports
import pypandoc
import hashlib
import secrets
from datetime import datetime, timedelta

# Load .env file explicitly, looking for it in the 'backend' directory
load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), '.env'))

api_key = os.environ.get("GOOGLE_API_KEY")
gemini_api_key = os.environ.get("GEMINI_API_KEY") # Check for GEMINI_API_KEY as well

print(f"DEBUG: GOOGLE_API_KEY loaded: {'*****' + api_key[-5:] if api_key else 'Not set'}")
print(f"DEBUG: GEMINI_API_KEY loaded: {'*****' + gemini_api_key[-5:] if gemini_api_key else 'Not set'}")


# Session store for document chunks used by the React client
SESSION_STORE: Dict[str, Dict] = {}
SESSION_TTL_SECONDS = 60 * 60 * 12  # expire sessions after 12h to free memory
EMBEDDING_MODEL_NAME = "models/text-embedding-004"
GENERATIVE_MODEL_NAME = os.environ.get("GEMINI_MODEL_NAME", "gemini-2.5-flash") # Default to a widely available model

# User store for authentication (in production, use a database)
USER_STORE: Dict[str, Dict] = {}  # email -> {password_hash, created_at}
AUTH_TOKENS: Dict[str, Dict] = {}  # token -> {email, expires_at}
TOKEN_EXPIRY_HOURS = 24

# Instantiate embedding model globally
embedding_model = GoogleGenerativeAIEmbeddings(model=EMBEDDING_MODEL_NAME)

app = FastAPI(title="Document Processor API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class RegisterRequest(BaseModel):
    email: str
    password: str

class LoginRequest(BaseModel):
    email: str
    password: str

class TokenRequest(BaseModel):
    token: str

class AuthResponse(BaseModel):
    success: bool
    message: str
    token: Optional[str] = None

class AskRequest(BaseModel):
    session_id: str
    question: str
    selected_files: Optional[List[str]] = None # Added for explicit file selection

class AskResponse(BaseModel):
    answer: str
    document_context_message: str

class ProcessFileRequest(BaseModel):
    session_id: str
    file_names: List[str] # Changed to accept multiple file names
    format: Optional[str] = None # Added format for download

class TimelineEvent(BaseModel):
    date: str
    event: str
    page: int

class TimelineResponse(BaseModel):
    timeline: List[TimelineEvent]
    message: str

class SummarizeRequest(BaseModel):
    text: str

class SummarizeResponse(BaseModel):
    summary: str
    message: str

# New Pydantic models for multi-file summarization
class FileSummary(BaseModel):
    file_name: str
    summary: str
    message: str

class MultiFileSummariesResponse(BaseModel):
    summaries: List[FileSummary]
    message: str

# New Pydantic models for multi-file duplicate detection reports
class DuplicateReport(BaseModel):
    file_name: str
    file_type: str
    duplicates_found: bool
    duplicate_map: Dict[str, List[str]]
    duplicate_percentage: float
    total_units: int
    unique_units: int
    duplicate_units: int
    processed_file_content: Optional[str] = None # Base64 encoded PDF
    message: str

class MultiFileDuplicateReportsResponse(BaseModel):
    reports: List[DuplicateReport]
    message: str

class KnowledgeGraphRequest(BaseModel):
    session_id: str
    file_names: List[str] # Changed to accept multiple file names
    extraction_method: str = "spacy"
    merge_documents: bool = False

class KnowledgeGraphResponse(BaseModel):
    graph_data: Dict[str, Any]
    message: str


def check_google_api_key():
    if "GOOGLE_API_KEY" not in os.environ:
        raise HTTPException(status_code=400, detail="GOOGLE_API_KEY missing")

class EntityExtractor:
    def __init__(self):
        pass # No spaCy model to load

    def extract_with_gemini(self, text: str, api_key: str = None) -> List[Dict[str, Any]]:
        """Extract entities using Gemini API"""
        # Prioritize provided api_key, then GOOGLE_API_KEY from environment, then GEMINI_API_KEY
        current_api_key = api_key or os.getenv("GOOGLE_API_KEY") or os.getenv("GEMINI_API_KEY")
        print(f"DEBUG (extract_with_gemini): Using API key: {'*****' + current_api_key[-5:] if current_api_key else 'Not set'}")

        if not current_api_key:
            raise ValueError("Gemini API key not provided. Ensure GOOGLE_API_KEY or GEMINI_API_KEY is set.")
        
        # Truncate very long texts
        if len(text) > 10000:
            text = text[:10000] + "..."
        
        prompt = f"""
        Extract all named entities from the following text and categorize them into:
        PERSON, ORGANIZATION, LOCATION, DATE, PRODUCT, EVENT, OTHER.
        
        Return ONLY a JSON array of entities in this format:
        [{{"text": "entity text", "type": "ENTITY_TYPE", "context": "brief context"}}]
        
        Text: {text}
        """
        
        try:
            # Use GENERATIVE_MODEL_NAME from environment variables for consistency
            model_url = f"https://generativelanguage.googleapis.com/v1/models/{GENERATIVE_MODEL_NAME}:generateContent"
            response = requests.post(
                model_url,
                headers={"Content-Type": "application/json"},
                params={"key": current_api_key},
                json={
                    "contents": [{
                        "parts": [{"text": prompt}]
                    }],
                    "generationConfig": { # Add generationConfig to control temperature
                        "temperature": 0.0
                    }
                }
            )
            
            if response.status_code == 200:
                result = response.json()
                entities_text = result['candidates'][0]['content']['parts'][0]['text']
                # Clean response and parse JSON
                entities_text = re.sub(r'```json\n?|\n?```', '', entities_text).strip()
                try:
                    return json.loads(entities_text)
                except json.JSONDecodeError as json_e:
                    # Attempt a more robust clean-up if initial parsing fails
                    print(f"DEBUG: JSONDecodeError. Attempting to clean problematic output: {entities_text[:200]}...")
                    # Remove any leading/trailing non-JSON characters and try again
                    match = re.search(r'\[.*\]|\{.*\}', entities_text, re.DOTALL)
                    if match:
                        cleaned_entities_text = match.group(0)
                        try:
                            return json.loads(cleaned_entities_text)
                        except json.JSONDecodeError:
                            raise Exception(f"Failed to parse JSON after re-cleaning: {cleaned_entities_text[:100]}... Original error: {json_e}")
                    else:
                        raise Exception(f"No JSON structure found after initial cleaning: {entities_text[:100]}... Original error: {json_e}")
            else:
                raise Exception(f"Gemini API error: {response.status_code}")
                
        except Exception as e:
            raise Exception(f"Gemini extraction failed: {str(e)}")

class KnowledgeGraphProcessor:
    def __init__(self):
        self.entity_extractor = EntityExtractor()
        self.graph = nx.Graph()
    
    def process_documents(self, 
                         documents: List[Dict], 
                         extraction_method: str = "spacy",
                         merge_documents: bool = False) -> Dict[str, Any]:
        """
        Process documents and build knowledge graph
        """
        all_nodes = []
        all_edges = []
        document_graphs = []
        
        for doc_idx, document in enumerate(documents):
            text = document['content']
            filename = document['filename']
            
            # Extract entities (only using Gemini)
            entities = self.entity_extractor.extract_with_gemini(text)
            
            # Simple co-occurrence based relationships (can be done without spaCy)
            relationships = []
            # Use a more robust regex for sentence splitting
            sentences = re.split(r'(?<=[.!?])\s+', text.replace("\n", " "))
            for sentence in sentences:
                sentence_entities = [
                    ent for ent in entities 
                    if ent['text'].lower() in sentence.lower()
                ]
                for i, ent1 in enumerate(sentence_entities):
                    for j, ent2 in enumerate(sentence_entities[i+1:], i+1):
                        relationships.append({
                            "from": ent1['text'],
                            "to": ent2['text'],
                            "relation": "associated_with",
                            "context": sentence.strip()[:100]
                        })
            
            # Build graph for this document
            nodes, edges = self._build_graph_data(entities, relationships, doc_idx, filename)
            
            if merge_documents:
                all_nodes.extend(nodes)
                all_edges.extend(edges)
            else:
                document_graphs.append({
                    "document": filename,
                    "nodes": nodes,
                    "edges": edges
                })
        
        # Deduplicate and merge if requested
        if merge_documents:
            all_nodes = self._deduplicate_nodes(all_nodes)
            all_edges = self._deduplicate_edges(all_edges)
            result = {"nodes": all_nodes, "edges": all_edges}
        else:
            result = {"documents": document_graphs}
        
        # Add metadata
        result.update({
            "total_nodes": len(all_nodes) if merge_documents else sum(len(doc["nodes"]) for doc in document_graphs),
            "total_edges": len(all_edges) if merge_documents else sum(len(doc["edges"]) for doc in document_graphs),
            "merge_documents": merge_documents
        })
        
        return result
    
    def _build_graph_data(self, entities: List[Dict], relationships: List[Dict], 
                         doc_idx: int, filename: str) -> Tuple[List[Dict], List[Dict]]:
        """Convert entities and relationships to graph format"""
        nodes = []
        edges = []
        node_ids = {}
        
        # Create nodes
        for i, entity in enumerate(entities):
            node_id = f"{doc_idx}_{i}"
            node_ids[entity['text']] = node_id
            
            nodes.append({
                "id": node_id,
                "label": entity['text'],
                "type": entity.get('type', 'ENTITY'),
                "document": filename,
                "context": entity.get('context', ''),
                "size": len(entity['text'])  # For visualization sizing
            })
        
        # Create edges
        for rel in relationships:
            from_id = node_ids.get(rel['from'])
            to_id = node_ids.get(rel['to'])
            
            if from_id and to_id:
                edges.append({
                    "from": from_id,
                    "to": to_id,
                    "relation": rel['relation'],
                    "context": rel.get('context', ''),
                    "document": filename
                })
        
        return nodes, edges
    
    def _deduplicate_nodes(self, nodes: List[Dict]) -> List[Dict]:
        """Deduplicate nodes across documents"""
        unique_nodes = {}
        for node in nodes:
            key = (node['label'], node['type'])
            if key not in unique_nodes:
                unique_nodes[key] = node
            else:
                # Merge documents list
                if 'documents' not in unique_nodes[key]:
                    unique_nodes[key]['documents'] = [unique_nodes[key].get('document')]
                unique_nodes[key]['documents'].append(node.get('document'))
                unique_nodes[key]['document'] = 'multiple'
        
        return list(unique_nodes.values())
    
    def _deduplicate_edges(self, edges: List[Dict]) -> List[Dict]:
        """Deduplicate edges across documents"""
        unique_edges = {}
        for edge in edges:
            key = (edge['from'], edge['to'], edge['relation'])
            if key not in unique_edges:
                unique_edges[key] = edge
        
        return list(unique_edges.values())


def extract_text(file_name: str, file_bytes: bytes) -> List[Document]:
    """Extract raw text from supported files, returning a list of Document objects."""
    lower_name = (file_name or "").lower()
    buffer = io.BytesIO(file_bytes)
    docs = []

    try:
        if lower_name.endswith(".pdf"):
            reader = PdfReader(buffer)
            for i, page in enumerate(reader.pages):
                text = page.extract_text() or ""
                docs.append(Document(page_content=text, metadata={"source": file_name, "page": i + 1}))
            # Always return docs, even if all pages are empty. preprocess_text will filter.
            return docs

        elif lower_name.endswith(".docx"):
            with tempfile.NamedTemporaryFile(delete=False, suffix=".docx") as tmp:
                tmp.write(file_bytes)
                tmp_path = tmp.name
            try:
                text = docx2txt.process(tmp_path) or "" # Ensure text is not None
                return [Document(page_content=text, metadata={"source": file_name})]
            finally:
                os.unlink(tmp_path)

        elif lower_name.endswith(".txt"):
            text = "" # Initialize text as empty string
            try:
                text = file_bytes.decode("utf-8")
            except UnicodeDecodeError:
                try:
                    text = file_bytes.decode("latin-1")
                except Exception:
                    text = "" # Ensure text is empty if both decodings fail
            
            # Create a Document even if text is empty or just whitespace.
            # preprocess_text or subsequent steps will handle empty content.
            return [Document(page_content=text, metadata={"source": file_name, "page": 1})]

        elif lower_name.endswith(".csv"):
            df = pd.read_csv(buffer)
            text = df.to_csv(index=False) or "" # Ensure text is not None
            return [Document(page_content=text, metadata={"source": file_name})]

        elif lower_name.endswith((".xlsx", ".xls")):
            df = pd.read_excel(buffer)
            text = df.to_csv(index=False) or "" # Ensure text is not None
            return [Document(page_content=text, metadata={"source": file_name, "page": 1})]

        elif lower_name.endswith((".png", ".jpg", ".jpeg")):
            try:
                img = Image.open(buffer)
                text = pytesseract.image_to_string(img) or "" # Ensure text is not None
                return [Document(page_content=text, metadata={"source": file_name, "page": 1})]
            except Exception:
                raise HTTPException(status_code=400, detail=f"Tesseract not found or image unreadable: {file_name}")

        elif lower_name.endswith(".pptx"):
            try:
                prs = Presentation(buffer)
                full_text = []
                for i, slide in enumerate(prs.slides):
                    slide_text = []
                    for shape in slide.shapes:
                        if hasattr(shape, "text"):
                            slide_text.append(shape.text)
                    if slide_text:
                        full_text.append(f"--- Slide {i + 1} ---\n" + "\n".join(slide_text))
                text = "\n\n".join(full_text) or "" # Ensure text is not None
                return [Document(page_content=text, metadata={"source": file_name})]
            except Exception as e:
                raise HTTPException(status_code=400, detail=f"Error reading PPTX {file_name}: {e}")

        elif lower_name.endswith(".html"):
            try:
                soup = BeautifulSoup(file_bytes.decode("utf-8"), "html.parser")
                text = soup.get_text(separator=" ", strip=True) or "" # Ensure text is not None
                return [Document(page_content=text, metadata={"source": file_name})]
            except Exception as e:
                raise HTTPException(status_code=400, detail=f"Error reading HTML {file_name}: {e}")

        elif lower_name.endswith(".rtf"):
            try:
                text = rtf_to_text(file_bytes.decode("latin-1")) or "" # Ensure text is not None
                return [Document(page_content=text, metadata={"source": file_name})]
            except Exception as e:
                raise HTTPException(status_code=400, detail=f"Error reading RTF {file_name}: {e}")

        # Generic text extraction for other formats: attempt to decode as UTF-8, then latin-1
        text = "" # Initialize text as empty string for generic handler
        try:
            text = file_bytes.decode("utf-8")
        except UnicodeDecodeError:
            try:
                text = file_bytes.decode("latin-1")
            except Exception:
                text = "" # Ensure text is empty if both decodings fail
        
        # Create a Document even if text is empty or just whitespace.
        # preprocess_text or subsequent steps will handle empty content.
        return [Document(page_content=text, metadata={"source": file_name, "page": 1})]

    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=400, detail=f"Error reading {file_name}: {exc}") from exc


def preprocess_text(documents: List[Document]) -> List[Document]:
    """Preprocess a list of Document objects by normalizing whitespace and splitting into chunks."""
    if not documents:
        return []
    
    modified_documents = []
    for doc in documents:
        # Prepend the filename to the content to make it searchable
        source_name = doc.metadata.get("source", "Unknown Document")
        # Add a clear separator to distinguish filename from content
        new_content = f"Document: {source_name}\n\n" + " ".join(doc.page_content.split())
        modified_documents.append(Document(page_content=new_content, metadata=doc.metadata))

    splitter = RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=150)
    return splitter.split_documents(modified_documents) # Use split_documents for Document objects


def embed_chunks_with_gemini(chunks: List[str]) -> List[List[float]]:
    """Embed document chunks using Gemini embeddings."""
    try:
        # LangChain handles batching internally; returns List[List[float]]
        return embedding_model.embed_documents(chunks)
    except google_exceptions.ResourceExhausted as e:
        error_msg = "Google API quota exceeded. You have reached the daily limit for free tier requests. Please try again later or upgrade your API plan."
        raise HTTPException(status_code=429, detail=error_msg) from e
    except Exception as exc:  # noqa: BLE001
        error_str = str(exc)
        # Check if it's a quota-related error in the error message
        if "quota" in error_str.lower() or "429" in error_str or "ResourceExhausted" in error_str:
            error_msg = "Google API quota exceeded. You have reached the daily limit for free tier requests. Please try again later or upgrade your API plan."
            raise HTTPException(status_code=429, detail=error_msg) from exc
        raise HTTPException(status_code=500, detail=f"Embedding error: {error_str}") from exc


def extract_filename_from_query(query: str, available_filenames: List[str]) -> Optional[str]:
    """Attempts to find an uploaded filename mentioned in the query."""
    lower_query = query.lower()
    for filename in available_filenames:
        lower_filename = filename.lower()
        # Using word boundaries to avoid partial matches
        if re.search(r'\b' + re.escape(lower_filename) + r'\b', lower_query):
            return filename
    return None

def select_relevant_chunks(question: str, session_payload: Dict, top_k: int = 3) -> List[Document]:
    """Return the top-k chunks (as Document objects) most similar to the question using FAISS search.
    Prioritizes chunks from a specific document if its filename is mentioned in the question.
    """
    
    # Use faiss_search directly for retrieval, as it already leverages the FAISS index
    all_retrieved_docs = faiss_search(session_payload["session_id"], question, k=len(session_payload["chunks_with_metadata"])) # Get all for re-ranking

    uploaded_files_data = session_payload["uploaded_files"]
    available_filenames = list(uploaded_files_data.keys())

    # Try to extract a specific filename from the question
    target_filename = extract_filename_from_query(question, available_filenames)
    
    relevant_docs = []
    
    if target_filename:
        # First, add top relevant chunks from the target file
        target_file_docs = []
        for doc in all_retrieved_docs:
            if doc.metadata.get("source") == target_filename:
                target_file_docs.append(doc)
            if len(target_file_docs) >= top_k: # Get up to top_k from target file
                break
        relevant_docs.extend(target_file_docs)
        
        # Then, if still not enough docs, add general relevant chunks (excluding those already added)
        remaining_to_fetch = top_k - len(relevant_docs)
        if remaining_to_fetch > 0:
            for doc in all_retrieved_docs:
                if doc not in relevant_docs: # Ensure no duplicates
                    relevant_docs.append(doc)
                if len(relevant_docs) >= top_k:
                    break
    else:
        # If no target filename, just return top_k most similar chunks from all documents directly from FAISS results
        relevant_docs = all_retrieved_docs[:top_k]
                
    return relevant_docs


def cleanup_sessions():
    """Drop expired sessions to keep memory use predictable."""
    now = time.time()
    expired = [
        session_id
        for session_id, payload in SESSION_STORE.items()
        if payload["created_at"] + SESSION_TTL_SECONDS < now
    ]
    for session_id in expired:
        SESSION_STORE.pop(session_id, None)


def faiss_search(session_id: str, query: str, k: int = 5):
    """
    Performs FAISS-based similarity search on stored embeddings.
    """
    if session_id not in SESSION_STORE:
        return []
    
    index = SESSION_STORE[session_id].get("faiss_index")
    embedding_vectors = SESSION_STORE[session_id].get("embeddings")
    docs = SESSION_STORE[session_id].get("chunks_with_metadata") # Corrected to use chunks_with_metadata

    if index is None or embedding_vectors is None:
        return []

    # Embed the query
    # The embedding model is already instantiated globally.
    # We call embed_query once per search to get the query vector.
    # The actual document embeddings are already stored in SESSION_STORE.
    query_embedding = embedding_model.embed_query(query)
    query_vector = np.array([query_embedding], dtype="float32")

    # Perform FAISS search
    # For IVF index, nprobe needs to be set for search performance vs accuracy.
    # A higher nprobe value means more centroids are visited, increasing accuracy but slowing down search.
    # Defaulting to a reasonable value like 10, but this can be tuned.
    index.nprobe = 10
    distances, indices = index.search(query_vector, k)

    results = []
    for i in indices[0]:
        if i < len(docs):
            results.append(docs[i])

    return results


def hash_password(password: str) -> str:
    """Hash password using SHA-256 with salt"""
    salt = secrets.token_hex(16)
    password_hash = hashlib.sha256((password + salt).encode()).hexdigest()
    return f"{salt}:{password_hash}"

def verify_password(password: str, password_hash: str) -> bool:
    """Verify password against hash"""
    try:
        salt, stored_hash = password_hash.split(":")
        computed_hash = hashlib.sha256((password + salt).encode()).hexdigest()
        return computed_hash == stored_hash
    except:
        return False

def validate_password_strength(password: str) -> Tuple[bool, List[str]]:
    """Validate password strength and return (is_valid, errors)"""
    errors = []
    
    if len(password) < 8:
        errors.append("Password must be at least 8 characters long")
    if len(password) > 128:
        errors.append("Password must be less than 128 characters")
    if not re.search(r"[a-z]", password):
        errors.append("Password must contain at least one lowercase letter")
    if not re.search(r"[A-Z]", password):
        errors.append("Password must contain at least one uppercase letter")
    if not re.search(r"\d", password):
        errors.append("Password must contain at least one number")
    if not re.search(r"[!@#$%^&*()_+\-=\[\]{};':\"\\|,.<>\/?]", password):
        errors.append("Password must contain at least one special character (!@#$%^&*()_+-=[]{}|;':\",./<>?)")
    
    return len(errors) == 0, errors

def validate_email(email: str) -> bool:
    """Validate email format"""
    pattern = r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'
    return re.match(pattern, email) is not None

def generate_token() -> str:
    """Generate a secure random token"""
    return secrets.token_urlsafe(32)

def cleanup_expired_tokens():
    """Remove expired authentication tokens"""
    current_time = datetime.now()
    expired_tokens = [
        token for token, data in AUTH_TOKENS.items()
        if data.get("expires_at", current_time) < current_time
    ]
    for token in expired_tokens:
        del AUTH_TOKENS[token]

@app.post("/register", response_model=AuthResponse)
async def register(payload: RegisterRequest):
    """Register a new user"""
    try:
        # Validate email
        if not validate_email(payload.email):
            return AuthResponse(
                success=False,
                message="Invalid email format. Please enter a valid email address."
            )
        
        # Check if user already exists
        if payload.email.lower() in USER_STORE:
            return AuthResponse(
                success=False,
                message="Email already registered. Please login instead."
            )
        
        # Validate password strength
        is_valid, errors = validate_password_strength(payload.password)
        if not is_valid:
            return AuthResponse(
                success=False,
                message="Password does not meet requirements: " + "; ".join(errors)
            )
        
        # Hash password and store user
        password_hash = hash_password(payload.password)
        USER_STORE[payload.email.lower()] = {
            "password_hash": password_hash,
            "created_at": datetime.now().isoformat()
        }
        
        # Generate token
        token = generate_token()
        expires_at = datetime.now() + timedelta(hours=TOKEN_EXPIRY_HOURS)
        AUTH_TOKENS[token] = {
            "email": payload.email.lower(),
            "expires_at": expires_at
        }
        
        cleanup_expired_tokens()
        
        return AuthResponse(
            success=True,
            message="Registration successful!",
            token=token
        )
    except Exception as e:
        return AuthResponse(
            success=False,
            message=f"Registration failed: {str(e)}"
        )

@app.post("/login", response_model=AuthResponse)
async def login(payload: LoginRequest):
    """Login user"""
    try:
        # Validate email format
        if not validate_email(payload.email):
            return AuthResponse(
                success=False,
                message="Invalid email format. Please enter a valid email address."
            )
        
        email_lower = payload.email.lower()
        
        # Check if user exists
        if email_lower not in USER_STORE:
            return AuthResponse(
                success=False,
                message="Email not registered. Please register first to create an account."
            )
        
        # Verify password
        stored_hash = USER_STORE[email_lower]["password_hash"]
        if not verify_password(payload.password, stored_hash):
            return AuthResponse(
                success=False,
                message="Invalid email or password. Please check your credentials."
            )
        
        # Generate new token
        token = generate_token()
        expires_at = datetime.now() + timedelta(hours=TOKEN_EXPIRY_HOURS)
        AUTH_TOKENS[token] = {
            "email": email_lower,
            "expires_at": expires_at
        }
        
        cleanup_expired_tokens()
        
        return AuthResponse(
            success=True,
            message="Login successful!",
            token=token
        )
    except Exception as e:
        return AuthResponse(
            success=False,
            message=f"Login failed: {str(e)}"
        )

@app.post("/validate_token")
async def validate_token(payload: TokenRequest):
    """Validate authentication token"""
    cleanup_expired_tokens()
    
    if payload.token in AUTH_TOKENS:
        token_data = AUTH_TOKENS[payload.token]
        # Check if token is expired
        if token_data.get("expires_at"):
            expires_at = token_data["expires_at"]
            if isinstance(expires_at, str):
                expires_at = datetime.fromisoformat(expires_at)
            if expires_at < datetime.now():
                # Token expired, remove it
                del AUTH_TOKENS[payload.token]
                return {"valid": False}
        return {"valid": True, "email": token_data["email"]}
    return {"valid": False}

@app.get("/password_requirements")
def get_password_requirements():
    """Get password requirements"""
    return {
        "requirements": [
            "At least 8 characters long",
            "At least one lowercase letter (a-z)",
            "At least one uppercase letter (A-Z)",
            "At least one number (0-9)",
            "At least one special character (!@#$%^&*()_+-=[]{}|;':\",./<>?)",
            "Maximum 128 characters"
        ]
    }

@app.get("/health")
def health_check():
    """Expose API key readiness for the React client."""
    return {
        "google_api_key": "GOOGLE_API_KEY" in os.environ,
        "sessions": len(SESSION_STORE),
    }

class TableUnderstandingRequest(BaseModel):
    session_id: str
    query: str
    
class TableUnderstandingResponse(BaseModel):
    answer: str
    message: str


@app.post("/process")
async def process_documents(files: List[UploadFile] = File(...)):
    check_google_api_key()

    if not files:
        raise HTTPException(status_code=400, detail="No files uploaded.")

    cleanup_sessions()
    all_raw_documents: List[Document] = [] # Will store Document objects from extract_text
    all_uploaded_files_data: Dict[str, bytes] = {} # Store filename to raw bytes mapping
    warnings: List[str] = []

    for upload in files:
        file_bytes = await upload.read()
        if not file_bytes:
            warnings.append(f"{upload.filename or 'file'} is empty.")
            continue

        all_uploaded_files_data[upload.filename or "unknown_file"] = file_bytes

        try:
            extracted_docs = extract_text(upload.filename or "file", file_bytes)
        except HTTPException as exc:
            warnings.append(exc.detail)
            continue

        if not extracted_docs:
            warnings.append(f"No readable text in {upload.filename}.")
            continue
        all_raw_documents.extend(extracted_docs)

    if not all_raw_documents:
        raise HTTPException(status_code=400, detail="No usable text extracted from any document.")

    # Preprocess all raw documents into chunks, preserving metadata
    all_chunks_with_metadata = preprocess_text(all_raw_documents)

    if not all_chunks_with_metadata:
        raise HTTPException(status_code=400, detail="No chunks generated after preprocessing.")

    # Extract raw text chunks for embedding
    all_chunks_raw_text = [doc.page_content for doc in all_chunks_with_metadata]

    try:
        embedding_vectors = np.array(
            embed_chunks_with_gemini(all_chunks_raw_text),
            dtype="float32"
        )
    except google_exceptions.ResourceExhausted as e:
        error_msg = "Google API quota exceeded. You have reached the daily limit for free tier requests. Please try again later or upgrade your API plan."
        raise HTTPException(status_code=429, detail=error_msg) from e
    except Exception as e:
        error_str = str(e)
        # Check if it's a quota-related error in the error message
        if "quota" in error_str.lower() or "429" in error_str or "ResourceExhausted" in error_str:
            error_msg = "Google API quota exceeded. You have reached the daily limit for free tier requests. Please try again later or upgrade your API plan."
            raise HTTPException(status_code=429, detail=error_msg) from e
        raise HTTPException(status_code=500, detail=f"Failed to generate embeddings: {error_str}") from e

    # Build FAISS index (Approximate Nearest Neighbor - IVF)
    dimension = embedding_vectors.shape[1]
    nlist = min(100, len(embedding_vectors)) # Number of inverted lists, typically sqrt(N) or N/log(N)
                                             # Ensure nlist is not greater than the number of vectors
    quantizer = faiss.IndexFlatL2(dimension)  # The coarsest quantizer
    index = faiss.IndexIVFFlat(quantizer, dimension, nlist, faiss.METRIC_L2)

    # Train the index. Training is crucial for IVF indexes.
    # It learns the centroids for the inverted lists.
    # For small datasets, all vectors can be used for training.
    # For very large datasets, a representative subset should be used.
    if not index.is_trained:
        index.train(embedding_vectors)
    
    # Add vectors to the trained index
    index.add(embedding_vectors)

    session_id = str(uuid.uuid4())
    SESSION_STORE[session_id] = {
        "uploaded_files": all_uploaded_files_data, # Store the raw bytes of all uploaded files
        "chunks": all_chunks_raw_text,
        "chunks_with_metadata": all_chunks_with_metadata, # Keep original chunks
        "embeddings": embedding_vectors,
        "faiss_index": index,
        "created_at": time.time(),
    }

    return {
        "session_id": session_id,
        "chunk_count": len(all_chunks_raw_text), # Corrected to use the existing list of raw text chunks
        "cached_embeddings": False,
        "warnings": warnings,
        "message": f"ETL completed for {len(files)} documents. You can now ask questions.",
    }

def extract_table(file_name: str, file_bytes: bytes):
    buffer = io.BytesIO(file_bytes)
    if file_name.lower().endswith(".csv"):
        df = pd.read_csv(buffer)
    elif file_name.lower().endswith((".xlsx", ".xls")):
        df = pd.read_excel(buffer)
    elif file_name.lower().endswith(".pdf"):
        try:
            tables = camelot.read_pdf(buffer, pages='all', flavor='stream') # 'stream' for better table detection
            if tables:
                # Concatenate all tables from all pages into a single DataFrame
                all_dfs = [table.df for table in tables]
                df = pd.concat(all_dfs, ignore_index=True) if all_dfs else pd.DataFrame()
            else:
                return None # No tables found
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Error extracting tables from PDF: {e}")
    else:
        return None # Unsupported file format for table extraction
    return df

@app.post("/table_understanding", response_model=TableUnderstandingResponse)
async def table_understanding(session_id: str, file: UploadFile = File(...), query: str = ""):
    check_google_api_key()

    if not file:
        raise HTTPException(status_code=400, detail="No file uploaded.")
    if not query:
        raise HTTPException(status_code=400, detail="No query provided for table understanding.")

    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail=f"{file.filename or 'file'} is empty.")

    try:
        df = extract_table(file.filename or "file", file_bytes)
        if df is None or df.empty:
            return TableUnderstandingResponse(answer="No tables found or could not extract tables from the file.", message="Failed to extract tables.")

        table_text = df.to_csv(index=False)
        prompt = f"""
        You are a data analyst AI. Here is a table:

        {table_text}

        Answer the following question based on this table:

        {query}
        """

        # Reverted to use OpenAI client for table understanding as it was originally,
        # but corrected API key usage to GOOGLE_API_KEY
        client = OpenAI(api_key=os.environ.get("GOOGLE_API_KEY")) # Use GOOGLE_API_KEY for OpenAI client
        response = client.chat.completions.create(
            model=GENERATIVE_MODEL_NAME, # Use the model defined in the app
            messages=[{"role": "user", "content": prompt}],
            temperature=0.2,
            max_tokens=500
        )

        answer = response.choices[0].message.content
        return TableUnderstandingResponse(answer=answer, message="Table analyzed successfully.")

    except HTTPException as e:
        raise e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to process table understanding request: {str(e)}")


@app.post("/ask", response_model=AskResponse)
def ask_question(payload: AskRequest):
    check_google_api_key()

    session = SESSION_STORE.get(payload.session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found. Re-process documents.")

    all_uploaded_files = list(session["uploaded_files"].keys())
    
    # Determine the set of files to consider for the question
    if payload.selected_files:
        # Filter to ensure only actual uploaded files are considered
        considered_files = [f for f in payload.selected_files if f in all_uploaded_files]
        if not considered_files:
            raise HTTPException(status_code=400, detail="Selected files not found in session or no valid files selected.")
    else:
        # If no specific files are selected, consider all uploaded documents in the session
        considered_files = all_uploaded_files

    print(f"DEBUG: Selected files for /ask endpoint: {considered_files}")

    # Generate document context message
    if len(considered_files) == 1:
        document_context_message = f"Answering based on the selected document: '{considered_files[0]}'."
    elif len(considered_files) > 1:
        document_context_message = f"Answering based on the following {len(considered_files)} documents: {', '.join(f"'{f}'" for f in considered_files)}."
    else:
        document_context_message = "No specific documents were considered for this question. This might happen if no files were uploaded or selected."

    # Retrieve most similar chunks using FAISS
    # Retrieve most similar chunks using FAISS.
    # If selected_files are provided, filter the chunks before FAISS search to restrict context.
    # Otherwise, search across all chunks in the session.
    
    # Filter the chunks_with_metadata by selected files if specified
    if considered_files:
        filtered_chunks_with_metadata = [
            doc for doc in session["chunks_with_metadata"]
            if doc.metadata.get("source") in considered_files
        ]
        # Create a temporary FAISS index and embeddings for the filtered chunks
        if not filtered_chunks_with_metadata:
            return AskResponse(
                answer="I could not find relevant information in the selected documents to answer your question.",
                document_context_message=document_context_message
            )

        filtered_raw_texts = [doc.page_content for doc in filtered_chunks_with_metadata]
        try:
            filtered_embeddings = np.array(
                embed_chunks_with_gemini(filtered_raw_texts),
                dtype="float32"
            )
        except HTTPException:
            # Re-raise HTTPException (which includes quota errors) as-is
            raise
        except Exception as e:
            error_str = str(e)
            if "quota" in error_str.lower() or "429" in error_str or "ResourceExhausted" in error_str:
                error_msg = "Google API quota exceeded. You have reached the daily limit for free tier requests. Please try again later or upgrade your API plan."
                raise HTTPException(status_code=429, detail=error_msg) from e
            raise
        
        # Build a temporary FAISS index for filtered documents
        dimension = filtered_embeddings.shape[1]
        nlist = min(100, len(filtered_embeddings))
        quantizer = faiss.IndexFlatL2(dimension)
        temp_index = faiss.IndexIVFFlat(quantizer, dimension, nlist, faiss.METRIC_L2)
        if not temp_index.is_trained:
            temp_index.train(filtered_embeddings)
        temp_index.add(filtered_embeddings)
        
        # Embed the query
        query_embedding = embedding_model.embed_query(payload.question)
        query_vector = np.array([query_embedding], dtype="float32")

        # Perform FAISS search on the temporary index
        temp_index.nprobe = 10
        distances, indices = temp_index.search(query_vector, k=5) # Get top 5 from filtered
        
        retrieved_docs = []
        for i in indices[0]:
            if i < len(filtered_chunks_with_metadata):
                retrieved_docs.append(filtered_chunks_with_metadata[i])
    else:
        # If no specific files are selected, search across all documents in the session
        retrieved_docs = faiss_search(payload.session_id, payload.question, k=5)

    if not retrieved_docs:
        # If no relevant docs found after filtering, provide a message and still return the document context.
        return AskResponse(
            answer="I could not find relevant information in the selected documents to answer your question.",
            document_context_message=document_context_message
        )

    llm = ChatGoogleGenerativeAI(
        model=GENERATIVE_MODEL_NAME,
        temperature=0.0,
        max_output_tokens=1024,
    )

    prompt_template = """You are an assistant that provides answers based SOLELY on the provided document context.
If the answer to the question cannot be found within the provided context, clearly state "I cannot find information about that in the selected documents." Do not use any outside knowledge. Keep the answer concise.

Context: {context}

Question: {question}

Answer:"""

    prompt = PromptTemplate(
        template=prompt_template,
        input_variables=["context", "question"],
    )

    def format_docs(docs: List[Document]):
        formatted_string = []
        for doc in docs:
            source = doc.metadata.get("source", "Unknown Document")
            page = doc.metadata.get("page", None)
            if page:
                formatted_string.append(f"--- Document: {source} (Page: {page}) ---\n{doc.page_content}")
            else:
                formatted_string.append(f"--- Document: {source} ---\n{doc.page_content}")
        return "\n\n".join(formatted_string)

    rag_chain = (
        {
            "context": lambda x: format_docs(retrieved_docs),
            "question": RunnablePassthrough()
        }
        | prompt
        | llm
        | StrOutputParser()
    )

    try:
        result = rag_chain.invoke({"question": payload.question})
    except google_exceptions.ResourceExhausted as e:
        error_msg = "Google API quota exceeded. You have reached the daily limit for free tier requests. Please try again later or upgrade your API plan."
        raise HTTPException(status_code=429, detail=error_msg) from e
    except Exception as exc:
        error_str = str(exc)
        # Check if it's a quota-related error in the error message
        if "quota" in error_str.lower() or "429" in error_str or "ResourceExhausted" in error_str:
            error_msg = "Google API quota exceeded. You have reached the daily limit for free tier requests. Please try again later or upgrade your API plan."
            raise HTTPException(status_code=429, detail=error_msg) from exc
        raise HTTPException(status_code=500, detail=f"Failed to process question: {error_str}") from exc

    return AskResponse(
        answer=result, 
        document_context_message=document_context_message
    )


def extract_timeline_events(documents: List[Document]) -> List[TimelineEvent]:
    timeline_events: List[TimelineEvent] = []

    for doc in documents:
        page_content = doc.page_content
        page_number = doc.metadata.get("page", 0)
        
        print(f"Processing document from source: {doc.metadata.get('source', 'unknown')} page: {page_number}")
        print(f"Page Content (first 200 chars): {page_content[:200]}...")

        # Split text into sentences for more precise event association, similar to test.py
        # Using a more robust regex for sentence splitting than simple '. '
        sentences = re.split(r'(?<=[.!?])\s+', page_content.replace("\n", " ")) # Normalize newlines first
        print(f"Number of sentences: {len(sentences)}")

        for sentence_idx, sentence in enumerate(sentences):
            # Find dates within each sentence, simplifying to only get datetime objects as in test.py
            matches = list(datefinder.find_dates(sentence, strict=False))
            
            if matches:
                print(f"Sentence {sentence_idx} with date match: {sentence.strip()[:100]}...")
                print(f"Matches found: {matches}")

            for date_obj in matches: # Each match is now just a datetime object
                event_text = sentence.strip() # The entire sentence is the event

                if date_obj and event_text:
                    event_text = re.sub(r'\s+', ' ', event_text).strip()
                    max_event_length = 500
                    if len(event_text) > max_event_length:
                        event_text = event_text[:max_event_length] + "..."

                    formatted_date = date_obj.strftime("%Y-%m-%d")
                    timeline_events.append(TimelineEvent(date=formatted_date, event=event_text, page=page_number))
                    print(f"Added event: Date={formatted_date}, Event={event_text[:50]}, Page={page_number}")

    # Sort events chronologically
    timeline_events.sort(key=lambda x: datetime.strptime(x.date, "%Y-%m-%d"))
    print(f"Total timeline events extracted: {len(timeline_events)}")

    return timeline_events


@app.post("/timeline", response_model=TimelineResponse)
async def get_document_timeline(payload: ProcessFileRequest):
    check_google_api_key()

    session = SESSION_STORE.get(payload.session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found. Re-process documents.")

    all_extracted_docs: List[Document] = []
    messages: List[str] = []

    for file_name in payload.file_names:
        file_bytes = session["uploaded_files"].get(file_name)
        if not file_bytes:
            messages.append(f"File '{file_name}' not found in session.")
            continue

        try:
            extracted_docs_for_file = extract_text(file_name, file_bytes)
            if not extracted_docs_for_file:
                messages.append(f"Could not extract text from '{file_name}'.")
                continue
            all_extracted_docs.extend(extracted_docs_for_file)
        except HTTPException as e:
            messages.append(f"Error processing '{file_name}': {e.detail}")
        except Exception as e:
            messages.append(f"Unexpected error processing '{file_name}': {str(e)}")

    if not all_extracted_docs:
        raise HTTPException(status_code=400, detail="No usable text extracted from selected documents for timeline.")

    try:
        combined_timeline = extract_timeline_events(all_extracted_docs)
        if not combined_timeline:
            messages.append("No dates or events found in the selected documents.")
        else:
            messages.append("Timeline extracted successfully from all selected documents.")

        return TimelineResponse(timeline=combined_timeline, message="\n".join(messages).strip() or "Timeline processing complete.")

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to extract combined timeline: {str(e)}")


async def get_summary_from_llm(text: str) -> str:
    """Helper function to get summary from LLM."""
    if not text.strip():
        return ""

    llm = ChatGoogleGenerativeAI(
        model=GENERATIVE_MODEL_NAME,
        temperature=0.0,
        max_output_tokens=1024,
    )
    
    # Updated prompt for better summarization
    prompt_template = """Please provide a concise summary of the following text. 
    If the text is too short, lacks substantial information, or cannot be summarized, 
    please respond with 'Unable to summarize this content.'

    Text to summarize:
    {text}

    Concise Summary:"""

    prompt = PromptTemplate(
        template=prompt_template,
        input_variables=["text"])

    chain = (
        {"text": RunnablePassthrough()}
        | prompt
        | llm
        | StrOutputParser()
    )

    try:
        response = await chain.ainvoke({"text": text})
        summary = response.strip()
        # Further check for unhelpful summaries, like if it just repeats the "Unable to summarize" phrase
        if summary.lower().startswith("unable to summarize this content") or len(summary) < 20: # arbitrary length for "useful" summary
            return "" # Treat as no summary produced
        return summary
    except google_exceptions.ResourceExhausted:
        # Quota exceeded - return empty to allow graceful degradation
        return ""
    except Exception:
        # Return empty on any other LLM error to allow graceful degradation
        return ""


@app.post("/summarize", response_model=SummarizeResponse)
async def summarize_text(payload: SummarizeRequest):
    check_google_api_key()

    if not payload.text.strip():
        raise HTTPException(status_code=400, detail="No text provided for summarization.")

    try:
        summary = await get_summary_from_llm(payload.text)
        if not summary:
            return SummarizeResponse(summary="", message="The generative model could not produce a useful summary for this text content.")
        return SummarizeResponse(summary=summary, message="Text summarized successfully.")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to summarize text: {str(e)}")


@app.post("/summarize_file", response_model=MultiFileSummariesResponse)
async def summarize_file(payload: ProcessFileRequest):
    check_google_api_key()

    session = SESSION_STORE.get(payload.session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found. Re-process documents.")

    if not payload.file_names:
        raise HTTPException(status_code=400, detail="No files selected for summarization.")

    all_file_summaries: List[FileSummary] = []
    overall_messages: List[str] = []

    for file_name in payload.file_names:
        file_bytes = session["uploaded_files"].get(file_name)
        if not file_bytes:
            all_file_summaries.append(FileSummary(file_name=file_name, summary="", message=f"File '{file_name}' not found in session."))
            overall_messages.append(f"File '{file_name}' not found.")
            continue

        try:
            extracted_docs = extract_text(file_name, file_bytes)
            if not extracted_docs:
                all_file_summaries.append(FileSummary(file_name=file_name, summary="", message=f"Could not extract text from '{file_name}' to summarize."))
                overall_messages.append(f"Could not extract text from '{file_name}'.")
                continue

            full_text = "\n".join([doc.page_content for doc in extracted_docs])

            if not full_text.strip():
                all_file_summaries.append(FileSummary(file_name=file_name, summary="", message=f"No readable text found in '{file_name}' to summarize."))
                overall_messages.append(f"No text in '{file_name}'.")
                continue

            summary = await get_summary_from_llm(full_text)
            
            if not summary:
                all_file_summaries.append(FileSummary(file_name=file_name, summary="", message=f"The generative model could not produce a useful summary for '{file_name}'s content."))
                overall_messages.append(f"No useful summary for '{file_name}'.")
            else:
                all_file_summaries.append(FileSummary(file_name=file_name, summary=summary, message=f"File '{file_name}' summarized successfully."))
                overall_messages.append(f"'{file_name}' summarized.")

        except HTTPException as e:
            all_file_summaries.append(FileSummary(file_name=file_name, summary="", message=f"Error summarizing '{file_name}': {e.detail}"))
            overall_messages.append(f"Error summarizing '{file_name}'.")
        except Exception as e:
            all_file_summaries.append(FileSummary(file_name=file_name, summary="", message=f"Unexpected error summarizing '{file_name}': {str(e)}"))
            overall_messages.append(f"Unexpected error for '{file_name}'.")

    if not all_file_summaries:
        raise HTTPException(status_code=400, detail="No files were successfully processed for summarization.")

    return MultiFileSummariesResponse(summaries=all_file_summaries, message="Summarization process completed for selected files: " + "; ".join(overall_messages))


@app.post("/detect_duplicates", response_model=MultiFileDuplicateReportsResponse)
async def detect_duplicates(payload: ProcessFileRequest):
    check_google_api_key()

    session = SESSION_STORE.get(payload.session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found. Re-process documents.")

    if not payload.file_names:
        raise HTTPException(status_code=400, detail="No files selected for duplicate detection.")

    all_duplicate_reports: List[DuplicateReport] = []
    overall_messages: List[str] = []

    embedder = GoogleGenerativeAIEmbeddings(model=EMBEDDING_MODEL_NAME)
    SEMANTIC_SIMILARITY_THRESHOLD = 0.95

    for file_name in payload.file_names:
        file_bytes = session["uploaded_files"].get(file_name)
        if not file_bytes:
            overall_messages.append(f"File '{file_name}' not found in session.")
            continue

        lower_name = (file_name or "").lower()
        is_pdf = lower_name.endswith(".pdf")

        try:
            extracted_docs = extract_text(file_name, file_bytes)
            if not extracted_docs:
                all_duplicate_reports.append(DuplicateReport(
                    file_name=file_name, file_type="unknown", duplicates_found=False,
                    duplicate_map={}, duplicate_percentage=0.0, total_units=0,
                    unique_units=0, duplicate_units=0, message=f"Could not extract text from '{file_name}'."
                ))
                overall_messages.append(f"Could not extract text from '{file_name}'.")
                continue

            if is_pdf:
                page_texts = [doc.page_content for doc in extracted_docs]
                total_pages = len(page_texts)

                if not page_texts:
                    all_duplicate_reports.append(DuplicateReport(
                        file_name=file_name, file_type="pdf", duplicates_found=False,
                        duplicate_map={}, duplicate_percentage=0.0, total_units=0,
                        unique_units=0, duplicate_units=0, message=f"No readable text extracted from PDF pages in '{file_name}'."
                    ))
                    overall_messages.append(f"No readable PDF text in '{file_name}'.")
                    continue

                try:
                    page_embeddings = embedder.embed_documents(page_texts)
                except google_exceptions.ResourceExhausted:
                    all_duplicate_reports.append(DuplicateReport(
                        file_name=file_name, file_type="pdf", duplicates_found=False,
                        duplicate_map={}, duplicate_percentage=0.0, total_units=total_pages,
                        unique_units=0, duplicate_units=0,
                        message=f"Google API quota exceeded. Could not process '{file_name}' for duplicate detection."
                    ))
                    overall_messages.append(f"API quota exceeded for '{file_name}'.")
                    continue
                except Exception as e:
                    error_str = str(e)
                    if "quota" in error_str.lower() or "429" in error_str or "ResourceExhausted" in error_str:
                        all_duplicate_reports.append(DuplicateReport(
                            file_name=file_name, file_type="pdf", duplicates_found=False,
                            duplicate_map={}, duplicate_percentage=0.0, total_units=total_pages,
                            unique_units=0, duplicate_units=0,
                            message=f"Google API quota exceeded. Could not process '{file_name}' for duplicate detection."
                        ))
                        overall_messages.append(f"API quota exceeded for '{file_name}'.")
                        continue
                    raise

                duplicate_map = {}
                semantically_unique_pages = set(range(1, total_pages + 1))

                for i in range(total_pages):
                    if (i + 1) not in semantically_unique_pages:
                        continue
                    for j in range(i + 1, total_pages):
                        if (j + 1) not in semantically_unique_pages:
                            continue
                        similarity = cosine_similarity([page_embeddings[i]], [page_embeddings[j]])[0][0]
                        if similarity >= SEMANTIC_SIMILARITY_THRESHOLD:
                            if (i + 1) not in duplicate_map:
                                duplicate_map[i + 1] = []
                            duplicate_map[i + 1].append(j + 1)
                            semantically_unique_pages.discard(j + 1)

                duplicates_found = bool(duplicate_map)
                unique_pages_count = len(semantically_unique_pages)
                duplicate_pages_count = total_pages - unique_pages_count
                duplicate_percentage = (duplicate_pages_count / total_pages) * 100 if total_pages > 0 else 0.0

                processed_pdf_bytes = None
                if duplicates_found:
                    writer = PdfWriter()
                    reader_for_writing = PdfReader(io.BytesIO(file_bytes))
                    for page_num in sorted(list(semantically_unique_pages)):
                        writer.add_page(reader_for_writing.pages[page_num - 1])
                    buffer = io.BytesIO()
                    writer.write(buffer)
                    processed_pdf_bytes = buffer.getvalue()
                    buffer.close()

                all_duplicate_reports.append(DuplicateReport(
                    file_name=file_name, file_type="pdf", duplicates_found=duplicates_found,
                    duplicate_map={str(k): [str(p) for p in v] for k, v in duplicate_map.items()},
                    duplicate_percentage=duplicate_percentage, total_units=total_pages,
                    unique_units=unique_pages_count, duplicate_units=duplicate_pages_count,
                    processed_file_content=processed_pdf_bytes.decode('latin1') if processed_pdf_bytes else None,
                    message=f"Duplicate detection completed for PDF '{file_name}'."
                ))
                overall_messages.append(f"Duplicate detection for '{file_name}' completed.")

            else: # For non-PDF files
                content_chunks_with_metadata = preprocess_text(extracted_docs)
                if not content_chunks_with_metadata:
                    all_duplicate_reports.append(DuplicateReport(
                        file_name=file_name, file_type="other", duplicates_found=False,
                        duplicate_map={}, duplicate_percentage=0.0, total_units=0,
                        unique_units=0, duplicate_units=0, message=f"No chunks generated from '{file_name}' content after preprocessing."
                    ))
                    overall_messages.append(f"No chunks from '{file_name}'.")
                    continue

                content_chunks_raw_text = [doc.page_content for doc in content_chunks_with_metadata]
                total_chunks = len(content_chunks_raw_text)
                chunk_embeddings = embedder.embed_documents(content_chunks_raw_text)

                duplicate_chunk_map = {}
                semantically_unique_chunk_indices = set(range(total_chunks))

                for i in range(total_chunks):
                    if i not in semantically_unique_chunk_indices:
                        continue
                    for j in range(i + 1, total_chunks):
                        if j not in semantically_unique_chunk_indices:
                            continue
                        similarity = cosine_similarity([chunk_embeddings[i]], [chunk_embeddings[j]])[0][0]
                        if similarity >= SEMANTIC_SIMILARITY_THRESHOLD:
                            if i not in duplicate_chunk_map:
                                duplicate_chunk_map[i] = []
                            duplicate_chunk_map[i].append(j)
                            semantically_unique_chunk_indices.discard(j)

                duplicates_found = bool(duplicate_chunk_map)
                unique_chunks_count = len(semantically_unique_chunk_indices)
                duplicate_chunks_count = total_chunks - unique_chunks_count
                duplicate_percentage = (duplicate_chunks_count / total_chunks) * 100 if total_chunks > 0 else 0.0

                formatted_duplicate_map = {str(k + 1): [str(c + 1) for c in v] for k, v in duplicate_chunk_map.items()}

                all_duplicate_reports.append(DuplicateReport(
                    file_name=file_name, file_type="other", duplicates_found=duplicates_found,
                    duplicate_map=formatted_duplicate_map, duplicate_percentage=duplicate_percentage,
                    total_units=total_chunks, unique_units=unique_chunks_count,
                    duplicate_units=duplicate_chunks_count, message=f"Duplicate detection completed for non-PDF file '{file_name}'."
                ))
                overall_messages.append(f"Duplicate detection for '{file_name}' completed.")

        except HTTPException as e:
            overall_messages.append(f"Error processing '{file_name}': {e.detail}")
        except Exception as e:
            overall_messages.append(f"Unexpected error processing '{file_name}': {str(e)}")

    if not all_duplicate_reports:
        raise HTTPException(status_code=400, detail="No files were successfully processed for duplicate detection.")

    return MultiFileDuplicateReportsResponse(reports=all_duplicate_reports, message="Duplicate detection process completed for selected files: " + "; ".join(overall_messages))

def detect_duplicates_with_faiss(session_id: str, threshold: float = 0.85):
    """
    Detects duplicate chunks within a session using FAISS for similarity search.
    """
    if session_id not in SESSION_STORE:
        return []

    vectors = SESSION_STORE[session_id].get("embeddings")
    index = SESSION_STORE[session_id].get("faiss_index")
    docs = SESSION_STORE[session_id].get("chunks_with_metadata") # Corrected to use chunks_with_metadata

    if index is None or vectors is None or docs is None:
        return []

    duplicates = []

    for i in range(len(vectors)):
        # Search for closest match (k=2 to get the nearest neighbor excluding itself)
        distances, indices = index.search(np.array([vectors[i]]), 2)

        # The closest match will be itself (distance 0), so we look at the second result
        if len(indices[0]) > 1:
            neighbor_idx = indices[0][1]
            distance = distances[0][1]

            # Convert distance to similarity (assuming L2 distance, closer to 0 means more similar)
            # A common way to convert L2 distance to similarity is 1 / (1 + distance)
            # For cosine normalized vectors, it's 1 - (distance^2 / 2)
            # Since the prompt provided "1 / (1 + distances)", I'll stick to that.
            similarity = 1 / (1 + distance)

            if similarity >= threshold:
                duplicates.append((i, neighbor_idx, similarity))

    return duplicates


@app.post("/knowledge_graph", response_model=KnowledgeGraphResponse)
async def get_knowledge_graph(payload: KnowledgeGraphRequest):
    check_google_api_key()

    session = SESSION_STORE.get(payload.session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found. Re-process documents.")

    if not payload.file_names:
        raise HTTPException(status_code=400, detail="No files selected for knowledge graph generation.")

    all_extracted_docs: List[Document] = []
    messages: List[str] = []

    for file_name in payload.file_names:
        file_bytes = session["uploaded_files"].get(file_name)
        if not file_bytes:
            messages.append(f"File '{file_name}' not found in session.")
            continue

        try:
            extracted_docs_for_file = extract_text(file_name, file_bytes)
            if not extracted_docs_for_file:
                messages.append(f"Could not extract text from '{file_name}'.")
                continue
            all_extracted_docs.extend(extracted_docs_for_file)
        except HTTPException as e:
            messages.append(f"Error processing '{file_name}': {e.detail}")
        except Exception as e:
            messages.append(f"Unexpected error processing '{file_name}': {str(e)}")

    if not all_extracted_docs:
        raise HTTPException(status_code=400, detail="No usable text extracted from selected documents for knowledge graph.")

    # KnowledgeGraphProcessor expects a list of dicts with 'content' and 'filename'
    documents_for_kg = [
        {"content": doc.page_content, "filename": doc.metadata.get("source", "Unknown Document")}
        for doc in all_extracted_docs
    ]

    try:
        kg_processor = KnowledgeGraphProcessor()
        graph_data = kg_processor.process_documents(
            documents_for_kg,
            extraction_method=payload.extraction_method,
            merge_documents=payload.merge_documents
        )
        return KnowledgeGraphResponse(
            graph_data=graph_data,
            message="Knowledge graph generated successfully. " + " ".join(messages).strip()
        )
    except google_exceptions.ResourceExhausted as e:
        error_msg = "Google API quota exceeded. You have reached the daily limit for free tier requests. Please try again later or upgrade your API plan."
        raise HTTPException(status_code=429, detail=error_msg) from e
    except Exception as e:
        error_str = str(e)
        # Check if it's a quota-related error in the error message
        if "quota" in error_str.lower() or "429" in error_str or "ResourceExhausted" in error_str:
            error_msg = "Google API quota exceeded. You have reached the daily limit for free tier requests. Please try again later or upgrade your API plan."
            raise HTTPException(status_code=429, detail=error_msg) from e
        raise HTTPException(status_code=500, detail=f"Failed to generate knowledge graph: {error_str}") from e
@app.post("/download_file")
async def download_file(payload: ProcessFileRequest):
    check_google_api_key()
    
    # Clean up expired sessions BEFORE lookup
    cleanup_sessions()
    
    session = SESSION_STORE.get(payload.session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found. Please re-process documents.")
    
    if not payload.file_names or len(payload.file_names) != 1:
        raise HTTPException(status_code=400, detail="Exactly one file must be specified for download.")

    file_name = payload.file_names[0]
    file_bytes = session["uploaded_files"].get(file_name)
    if file_bytes is None:
        raise HTTPException(status_code=404, detail=f"File '{file_name}' not found in session.")

    original_ext = os.path.splitext(file_name)[1].lstrip('.').lower()
    target_format = (payload.format or original_ext).lower()

    # No conversion needed
    if target_format == original_ext:
        media_type, _ = mimetypes.guess_type(file_name)
        media_type = media_type or "application/octet-stream"
        return StreamingResponse(
            io.BytesIO(file_bytes),
            media_type=media_type,
            headers={"Content-Disposition": f"attachment; filename=\"{file_name}\""}
        )

    # Supported formats
    SUPPORTED_INPUT_FORMATS = {"pdf", "docx", "odt", "html", "md", "markdown", "txt", "rtf", "epub", "pptx", "xlsx", "xls", "csv"}
    SUPPORTED_OUTPUT_FORMATS = {"pdf", "docx", "rtf", "txt", "md", "html", "odt", "csv"}
    
    if original_ext not in SUPPORTED_INPUT_FORMATS:
        raise HTTPException(
            status_code=400,
            detail=f"Conversion not supported for .{original_ext} files. "
                   f"Supported input formats: {', '.join(sorted(SUPPORTED_INPUT_FORMATS))}"
        )

    if target_format not in SUPPORTED_OUTPUT_FORMATS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported output format: .{target_format}. "
                   f"Supported output formats: {', '.join(sorted(SUPPORTED_OUTPUT_FORMATS))}"
        )

    # Handle PDF as input - extract text first
    if original_ext == "pdf":
        try:
            # Extract text from PDF
            extracted_docs = extract_text(file_name, file_bytes)
            if not extracted_docs:
                raise HTTPException(status_code=400, detail="Could not extract text from PDF file.")
            
            # Combine all pages into single text
            full_text = "\n\n".join([doc.page_content for doc in extracted_docs])
            
            if not full_text.strip():
                raise HTTPException(status_code=400, detail="PDF contains no readable text.")
            
            # Convert PDF text to target format
            if target_format == "txt":
                output_bytes = full_text.encode("utf-8")
            elif target_format == "docx":
                # Create DOCX from text using python-docx
                doc = docx.Document()
                # Split text into paragraphs and add them
                paragraphs = full_text.split("\n\n")
                for para in paragraphs:
                    if para.strip():
                        doc.add_paragraph(para.strip())
                
                # Save to bytes
                docx_buffer = io.BytesIO()
                doc.save(docx_buffer)
                output_bytes = docx_buffer.getvalue()
            elif target_format in {"md", "markdown", "html", "rtf", "odt"}:
                # Use pypandoc to convert text to target format
                with tempfile.NamedTemporaryFile(mode='w', delete=False, suffix=".txt", encoding='utf-8') as tmp_txt:
                    tmp_txt.write(full_text)
                    tmp_txt_path = tmp_txt.name
                
                try:
                    converted = pypandoc.convert_file(
                        tmp_txt_path,
                        to=target_format,
                        format="txt"
                    )
                    output_bytes = converted.encode("utf-8") if isinstance(converted, str) else converted
                finally:
                    if os.path.exists(tmp_txt_path):
                        os.unlink(tmp_txt_path)
            else:
                raise HTTPException(status_code=400, detail=f"PDF to {target_format} conversion not supported.")
            
            new_file_name = f"{os.path.splitext(file_name)[0]}.{target_format}"
            media_type, _ = mimetypes.guess_type(new_file_name)
            media_type = media_type or "application/octet-stream"
            
            return StreamingResponse(
                io.BytesIO(output_bytes),
                media_type=media_type,
                headers={"Content-Disposition": f"attachment; filename=\"{new_file_name}\""}
            )
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"PDF conversion failed: {str(e)}")
    
    # Handle other input formats using pypandoc
    PANDOC_INPUT_FORMATS = {"docx", "odt", "html", "md", "markdown", "txt", "rtf", "epub"}
    
    # For formats that need text extraction first (pptx, xlsx, xls, csv)
    if original_ext in {"pptx", "xlsx", "xls", "csv"}:
        try:
            # Extract text first
            extracted_docs = extract_text(file_name, file_bytes)
            if not extracted_docs:
                raise HTTPException(status_code=400, detail=f"Could not extract text from {original_ext} file.")
            
            full_text = "\n\n".join([doc.page_content for doc in extracted_docs])
            
            if target_format == "txt":
                output_bytes = full_text.encode("utf-8")
            elif target_format == "docx":
                # Create DOCX from text
                doc = docx.Document()
                paragraphs = full_text.split("\n\n")
                for para in paragraphs:
                    if para.strip():
                        doc.add_paragraph(para.strip())
                docx_buffer = io.BytesIO()
                doc.save(docx_buffer)
                output_bytes = docx_buffer.getvalue()
            elif target_format in {"md", "markdown", "html", "rtf", "odt", "pdf"}:
                # Use pypandoc for conversion
                with tempfile.NamedTemporaryFile(mode='w', delete=False, suffix=".txt", encoding='utf-8') as tmp_txt:
                    tmp_txt.write(full_text)
                    tmp_txt_path = tmp_txt.name
                
                try:
                    converted = pypandoc.convert_file(
                        tmp_txt_path,
                        to=target_format,
                        format="txt"
                    )
                    output_bytes = converted.encode("utf-8") if isinstance(converted, str) else converted
                finally:
                    if os.path.exists(tmp_txt_path):
                        os.unlink(tmp_txt_path)
            elif target_format == "csv" and original_ext in {"xlsx", "xls"}:
                # Excel to CSV - use pandas
                buffer = io.BytesIO(file_bytes)
                df = pd.read_excel(buffer)
                csv_buffer = io.StringIO()
                df.to_csv(csv_buffer, index=False)
                output_bytes = csv_buffer.getvalue().encode("utf-8")
            else:
                raise HTTPException(status_code=400, detail=f"Conversion from {original_ext} to {target_format} not supported.")
            
            new_file_name = f"{os.path.splitext(file_name)[0]}.{target_format}"
            media_type, _ = mimetypes.guess_type(new_file_name)
            media_type = media_type or "application/octet-stream"
            
            return StreamingResponse(
                io.BytesIO(output_bytes),
                media_type=media_type,
                headers={"Content-Disposition": f"attachment; filename=\"{new_file_name}\""}
            )
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"File conversion failed: {str(e)}")
    
    # For formats supported directly by pypandoc
    if original_ext in PANDOC_INPUT_FORMATS:
        with tempfile.NamedTemporaryFile(delete=False, suffix=f".{original_ext}") as tmp_in:
            tmp_in.write(file_bytes)
            tmp_in_path = tmp_in.name

        try:
            converted = pypandoc.convert_file(
                tmp_in_path,
                to=target_format,
                format=original_ext
            )
            output_bytes = converted.encode("utf-8") if isinstance(converted, str) else converted
            new_file_name = f"{os.path.splitext(file_name)[0]}.{target_format}"
            media_type, _ = mimetypes.guess_type(new_file_name)
            media_type = media_type or "application/octet-stream"

            return StreamingResponse(
                io.BytesIO(output_bytes),
                media_type=media_type,
                headers={"Content-Disposition": f"attachment; filename=\"{new_file_name}\""}
            )
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"File conversion failed: {str(e)}")
        finally:
            if os.path.exists(tmp_in_path):
                os.unlink(tmp_in_path)
    
    raise HTTPException(status_code=400, detail=f"Conversion from {original_ext} to {target_format} is not supported.")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
