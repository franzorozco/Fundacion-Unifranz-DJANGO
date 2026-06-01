import uvicorn
import os

if __name__ == "__main__":
    print("Iniciando TQA Dashboard...")
    print("Programa ejecutandose en: http://localhost:8001")
    
    # Run the FastAPI server via uvicorn
    uvicorn.run("server.main:app", host="0.0.0.0", port=8001, reload=True)
