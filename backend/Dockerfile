# API image: FastAPI + ONNX Runtime, no PyTorch.
FROM python:3.12-slim

# JPEGMEM is libjpeg's own memory limit, a second barrier behind the checks in app/inference/photo.py.
# MALLOC_ARENA_MAX keeps freed memory from staying scattered over one pool per thread.
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    JPEGMEM=160M \
    MALLOC_ARENA_MAX=2 \
    PORT=8000

WORKDIR /app

COPY requirements.txt .
RUN pip install --require-hashes -r requirements.txt

COPY app ./app
COPY models/rails.onnx models/defects.onnx ./models/

# The code stays owned by root: the server only reads it.
RUN useradd --create-home --uid 1000 api
USER api

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s \
  CMD python -c "import urllib.request,os; urllib.request.urlopen(f'http://127.0.0.1:{os.environ[\"PORT\"]}/api/health')"

# --no-proxy-headers: the visitor's address is read by app/rate_limit.py, from the header named in
# CLIENT_IP_HEADER and nowhere else. uvicorn would otherwise accept one that visitors can write.
CMD ["sh", "-c", "exec uvicorn app.main:create_app --factory --host 0.0.0.0 --port ${PORT} --no-proxy-headers"]
