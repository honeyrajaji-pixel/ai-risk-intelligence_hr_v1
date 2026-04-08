class ARIPBaseException(Exception):
    """Base exception for AI Risk Intelligence Platform."""
    pass


class IngestionError(ARIPBaseException):
    """Error during signal ingestion."""
    pass


class ProcessingError(ARIPBaseException):
    """Error during AI processing pipeline."""
    pass


class GraphError(ARIPBaseException):
    """Error during knowledge graph operations."""
    pass


class VectorError(ARIPBaseException):
    """Error during vector store operations."""
    pass
