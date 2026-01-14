import React, { useState, useEffect, useRef } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { X, Plus, Move, Save, Trash2 } from 'lucide-react';

// Types for PDF field positions and properties
interface PDFField {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  type: 'signature' | 'text' | 'date' | 'checkbox';
  required: boolean;
  recipientIndex?: number;
}

interface PDFViewerProps {
  pdfUrl: string;
  fields: PDFField[];
  onFieldsUpdate: (fields: PDFField[]) => void;
  isEditing?: boolean;
  recipientCount?: number;
}

/**
 * PDFViewer component with field placement functionality
 * Provides PDF preview and allows adding/moving/resizing signature and form fields
 */
const PDFViewer: React.FC<PDFViewerProps> = ({
  pdfUrl,
  fields,
  onFieldsUpdate,
  isEditing = false,
  recipientCount = 1,
}) => {
  const [viewerFields, setViewerFields] = useState<PDFField[]>(fields);
  const [selectedField, setSelectedField] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [activeTool, setActiveTool] = useState<'move' | 'add-signature' | 'add-text' | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Sync external fields with internal state
  useEffect(() => {
    setViewerFields(fields);
  }, [fields]);

  // Handle container click to add new fields when in editing mode
  const handleContainerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isEditing || activeTool === null || e.target !== containerRef.current) return;

    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;

    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const newField: PDFField = {
      id: `field-${Date.now()}`,
      x,
      y,
      width: 150,
      height: 50,
      type: activeTool === 'add-signature' ? 'signature' : 'text',
      required: true,
      recipientIndex: 0, // Default to first recipient
    };

    const updatedFields = [...viewerFields, newField];
    setViewerFields(updatedFields);
    onFieldsUpdate(updatedFields);
    setSelectedField(newField.id);
  };

  // Handle field selection
  const handleFieldClick = (e: React.MouseEvent, fieldId: string) => {
    e.stopPropagation();
    if (!isEditing) return;
    setSelectedField(fieldId);
  };

  // Handle drag start
  const handleDragStart = (e: React.MouseEvent, fieldId: string) => {
    e.stopPropagation();
    if (!isEditing) return;
    
    setActiveTool('move');
    setSelectedField(fieldId);
    setIsDragging(true);
    
    const field = viewerFields.find(f => f.id === fieldId);
    const rect = containerRef.current?.getBoundingClientRect();
    
    if (field && rect) {
      setDragOffset({
        x: e.clientX - (rect.left + field.x),
        y: e.clientY - (rect.top + field.y),
      });
    }
  };

  // Handle drag movement
  useEffect(() => {
    if (!isDragging || !selectedField || !containerRef.current) return;

    const handleMouseMove = (e: MouseEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;

      const updatedFields = viewerFields.map(field => {
        if (field.id === selectedField) {
          return {
            ...field,
            x: e.clientX - rect.left - dragOffset.x,
            y: e.clientY - rect.top - dragOffset.y,
          };
        }
        return field;
      });

      setViewerFields(updatedFields);
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      setActiveTool(null);
      onFieldsUpdate(viewerFields);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, selectedField, viewerFields, dragOffset, onFieldsUpdate]);

  // Delete selected field
  const handleDeleteField = (fieldId: string) => {
    const updatedFields = viewerFields.filter(field => field.id !== fieldId);
    setViewerFields(updatedFields);
    onFieldsUpdate(updatedFields);
    setSelectedField(null);
  };

  // Change field recipient
  const handleRecipientChange = (fieldId: string, recipientIndex: number) => {
    const updatedFields = viewerFields.map(field => {
      if (field.id === fieldId) {
        return { ...field, recipientIndex };
      }
      return field;
    });
    setViewerFields(updatedFields);
    onFieldsUpdate(updatedFields);
  };

  // Render field indicators on top of the PDF
  const renderFields = () => {
    return viewerFields.map(field => {
      const isSelected = field.id === selectedField;
      const recipientColor = field.recipientIndex !== undefined 
        ? [`bg-blue-500`, `bg-green-500`, `bg-purple-500`, `bg-orange-500`][field.recipientIndex % 4]
        : `bg-blue-500`;

      return (
        <div
          key={field.id}
          className={`absolute border-2 ${isSelected ? 'border-primary' : `${recipientColor} bg-opacity-20`} 
                     rounded-md transition-all duration-200 cursor-move overflow-hidden`}
          style={{
            left: `${field.x}px`,
            top: `${field.y}px`,
            width: `${field.width}px`,
            height: `${field.height}px`,
          }}
          onClick={(e) => handleFieldClick(e, field.id)}
          onMouseDown={(e) => handleDragStart(e, field.id)}
        >
          <div className={`absolute top-0 left-0 right-0 p-1 text-xs font-medium text-white ${recipientColor}`}>
            {field.type.charAt(0).toUpperCase() + field.type.slice(1)}
            {field.required && ' *'}
            {field.recipientIndex !== undefined && ` (R${field.recipientIndex + 1})`}
          </div>
          
          {isEditing && isSelected && (
            <div className="absolute bottom-0 left-0 right-0 p-1 bg-background flex justify-end gap-1 border-t">
              <button 
                className="text-xs p-1 hover:text-red-500"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteField(field.id);
                }}
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      );
    });
  };

  // Render editing toolbar
  const renderToolbar = () => {
    if (!isEditing) return null;

    return (
      <div className="mb-4 flex flex-wrap gap-2">
        <Button 
          variant={activeTool === 'add-signature' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setActiveTool(activeTool === 'add-signature' ? null : 'add-signature')}
        >
          <Plus className="w-4 h-4 mr-1" />
          Add Signature Field
        </Button>
        <Button 
          variant={activeTool === 'add-text' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setActiveTool(activeTool === 'add-text' ? null : 'add-text')}
        >
          <Plus className="w-4 h-4 mr-1" />
          Add Text Field
        </Button>
        {selectedField && (
          <Button 
            variant="outline" 
            size="sm" 
            onClick={() => setSelectedField(null)}
          >
            <X className="w-4 h-4" />
          </Button>
        )}
      </div>
    );
  };

  return (
    <Card>
      <CardContent className="p-0">
        {renderToolbar()}
        
        <div 
          className="relative border-t overflow-hidden"
          style={{ minHeight: '600px' }}
        >
          {pdfUrl ? (
            <div className="relative" ref={containerRef} onClick={handleContainerClick}>
              <iframe
                src={pdfUrl}
                className="w-full min-h-[600px] border-0"
                title="Document Preview"
                style={{ pointerEvents: isEditing && activeTool ? 'none' : 'auto' }}
              />
              
              {/* Render field overlays */}
              <div className="absolute top-0 left-0 right-0 bottom-0 pointer-events-none">
                {renderFields()}
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center h-[600px] border border-dashed rounded-lg text-center">
              <Alert className="max-w-md">
                <AlertTitle>No Document Loaded</AlertTitle>
                <AlertDescription>
                  Please upload a document to preview and add signature fields.
                </AlertDescription>
              </Alert>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

export default PDFViewer;