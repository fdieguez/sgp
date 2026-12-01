package com.sgp.backend.service;

import com.google.api.client.googleapis.javanet.GoogleNetHttpTransport;
import com.google.api.client.json.JsonFactory;
import com.google.api.client.json.gson.GsonFactory;
import com.google.api.services.sheets.v4.Sheets;
import com.google.api.services.sheets.v4.SheetsScopes;
import com.google.api.services.sheets.v4.model.ValueRange;
import com.google.auth.http.HttpCredentialsAdapter;
import com.google.auth.oauth2.GoogleCredentials;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;
import java.security.GeneralSecurityException;
import java.util.Collections;
import java.util.List;

@Service
public class GoogleSheetsService {

    private static final String APPLICATION_NAME = "SGP Backend";
    private static final JsonFactory JSON_FACTORY = GsonFactory.getDefaultInstance();
    private static final String CREDENTIALS_FILE_PATH = "/credentials.json";
    private static final List<String> SCOPES = Collections.singletonList(SheetsScopes.SPREADSHEETS);

    private Sheets sheetsService;

    public GoogleSheetsService() throws IOException, GeneralSecurityException {
        // Inicializar el servicio de Google Sheets al arrancar
        this.sheetsService = createSheetsService();
    }

    private Sheets createSheetsService() throws IOException, GeneralSecurityException {
        InputStream in = GoogleSheetsService.class.getResourceAsStream(CREDENTIALS_FILE_PATH);
        if (in == null) {
            throw new IOException("Recurso no encontrado: " + CREDENTIALS_FILE_PATH);
        }

        GoogleCredentials credentials = GoogleCredentials.fromStream(in)
                .createScoped(SCOPES);

        return new Sheets.Builder(
                GoogleNetHttpTransport.newTrustedTransport(),
                JSON_FACTORY,
                new HttpCredentialsAdapter(credentials))
                .setApplicationName(APPLICATION_NAME)
                .build();
    }

    /**
     * Obtiene los títulos de todas las hojas contenidas en la planilla.
     */
    public List<String> getSheetTitles(String spreadsheetId) throws IOException {
        com.google.api.services.sheets.v4.model.Spreadsheet spreadsheet = sheetsService.spreadsheets()
                .get(spreadsheetId)
                .execute();
        List<com.google.api.services.sheets.v4.model.Sheet> sheets = spreadsheet.getSheets();
        List<String> titles = new java.util.ArrayList<>();
        for (com.google.api.services.sheets.v4.model.Sheet sheet : sheets) {
            titles.add(sheet.getProperties().getTitle());
        }
        return titles;
    }

    /**
     * Lee los valores de un rango específico de una planilla de Google Sheets.
     * 
     * @param spreadsheetId El ID de la planilla (extraído de la URL).
     * @param range         El rango en notación A1 (ej: "Planilla1!A1:E10").
     * @return Una lista de filas, donde cada fila es una lista de objetos (valores de celda).
     */
    public List<List<Object>> readSheet(String spreadsheetId, String range) throws IOException {
        ValueRange response = sheetsService.spreadsheets().values()
                .get(spreadsheetId, range)
                .execute();

        return response.getValues();
    }

    /**
     * Escribe valores en un rango específico de una planilla de Google Sheets.
     * 
     * @param spreadsheetId El ID de la planilla (extraído de la URL).
     * @param range         El rango en notación A1 (ej: "Planilla de Salida!A2:AB").
     * @param values        La matriz de valores a escribir.
     */
    public void writeSheet(String spreadsheetId, String range, List<List<Object>> values) throws IOException {
        ValueRange body = new ValueRange().setValues(values);
        sheetsService.spreadsheets().values()
                .update(spreadsheetId, range, body)
                .setValueInputOption("USER_ENTERED")
                .execute();
    }

    /**
     * Escribe múltiples rangos/filas en una sola petición HTTP (values.batchUpdate),
     * evitando superar la cuota de 60 escrituras por minuto de Google Sheets API.
     */
    public void batchWriteSheet(String spreadsheetId, List<ValueRange> data) throws IOException {
        if (data == null || data.isEmpty()) return;
        com.google.api.services.sheets.v4.model.BatchUpdateValuesRequest batchBody =
                new com.google.api.services.sheets.v4.model.BatchUpdateValuesRequest()
                        .setValueInputOption("USER_ENTERED")
                        .setData(data);
        sheetsService.spreadsheets().values()
                .batchUpdate(spreadsheetId, batchBody)
                .execute();
    }

    /**
     * Agrega valores de forma incremental en una planilla de Google Sheets.
     *
     * @param spreadsheetId El ID de la planilla (extraído de la URL).
     * @param range         El rango o nombre de la hoja en notación A1 (ej: "Planilla de Salida!A1").
     * @param values        La matriz de valores a agregar.
     */
    public void appendSheet(String spreadsheetId, String range, List<List<Object>> values) throws java.io.IOException {
        ValueRange body = new ValueRange().setValues(values);
        sheetsService.spreadsheets().values()
                .append(spreadsheetId, range, body)
                .setValueInputOption("USER_ENTERED")
                .setInsertDataOption("INSERT_ROWS")
                .execute();
    }

    /**
     * Limpia o vacía las celdas de un rango específico de una planilla de Google Sheets.
     *
     * @param spreadsheetId El ID de la planilla.
     * @param range         El rango en notación A1 (ej: "Planilla de Salida!A3:Z1000").
     */
    public void clearSheet(String spreadsheetId, String range) throws java.io.IOException {
        sheetsService.spreadsheets().values()
                .clear(spreadsheetId, range, new com.google.api.services.sheets.v4.model.ClearValuesRequest())
                .execute();
    }

    /**
     * Obtiene el identificador numérico interno (sheetId) de una pestaña por su nombre.
     */
    public Integer getSheetId(String spreadsheetId, String sheetName) throws java.io.IOException {
        com.google.api.services.sheets.v4.model.Spreadsheet spreadsheet = sheetsService.spreadsheets()
                .get(spreadsheetId)
                .execute();
        if (spreadsheet.getSheets() != null) {
            for (com.google.api.services.sheets.v4.model.Sheet sheet : spreadsheet.getSheets()) {
                if (sheet.getProperties() != null && sheetName.equals(sheet.getProperties().getTitle())) {
                    return sheet.getProperties().getSheetId();
                }
            }
        }
        return null;
    }

    /**
     * Inserta una columna vacía en la posición 0 (Columna A) desplazando las columnas existentes a la derecha.
     */
    public void insertColumnAtStart(String spreadsheetId, String sheetName) throws java.io.IOException {
        Integer sheetId = getSheetId(spreadsheetId, sheetName);
        if (sheetId == null) {
            throw new java.io.IOException("No se encontró la hoja '" + sheetName + "' en la planilla.");
        }
        com.google.api.services.sheets.v4.model.InsertDimensionRequest insertReq =
                new com.google.api.services.sheets.v4.model.InsertDimensionRequest()
                        .setRange(new com.google.api.services.sheets.v4.model.DimensionRange()
                                .setSheetId(sheetId)
                                .setDimension("COLUMNS")
                                .setStartIndex(0)
                                .setEndIndex(1))
                        .setInheritFromBefore(false);

        com.google.api.services.sheets.v4.model.BatchUpdateSpreadsheetRequest batchReq =
                new com.google.api.services.sheets.v4.model.BatchUpdateSpreadsheetRequest()
                        .setRequests(Collections.singletonList(
                                new com.google.api.services.sheets.v4.model.Request().setInsertDimension(insertReq)
                        ));
        sheetsService.spreadsheets().batchUpdate(spreadsheetId, batchReq).execute();
    }

    /**
     * Elimina una columna en el índice base-0 indicado (ej: 9 elimina la columna J).
     */
    public void deleteColumnAt(String spreadsheetId, String sheetName, int columnIndex) throws java.io.IOException {
        Integer sheetId = getSheetId(spreadsheetId, sheetName);
        if (sheetId == null) {
            throw new java.io.IOException("No se encontró la hoja '" + sheetName + "' en la planilla.");
        }
        com.google.api.services.sheets.v4.model.DeleteDimensionRequest deleteReq =
                new com.google.api.services.sheets.v4.model.DeleteDimensionRequest()
                        .setRange(new com.google.api.services.sheets.v4.model.DimensionRange()
                                .setSheetId(sheetId)
                                .setDimension("COLUMNS")
                                .setStartIndex(columnIndex)
                                .setEndIndex(columnIndex + 1));

        com.google.api.services.sheets.v4.model.BatchUpdateSpreadsheetRequest batchReq =
                new com.google.api.services.sheets.v4.model.BatchUpdateSpreadsheetRequest()
                        .setRequests(Collections.singletonList(
                                new com.google.api.services.sheets.v4.model.Request().setDeleteDimension(deleteReq)
                        ));
        sheetsService.spreadsheets().batchUpdate(spreadsheetId, batchReq).execute();
    }
}

