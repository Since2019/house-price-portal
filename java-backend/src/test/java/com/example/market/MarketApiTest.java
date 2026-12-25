package com.example.market;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class MarketApiTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private MlClient mlClient;

    @Test
    void statsCoverWholeDataset() throws Exception {
        mockMvc.perform(get("/api/market/stats"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.count").value(50))
                .andExpect(jsonPath("$.average_price").value(264600.0));
    }

    @Test
    void propertiesFilterByBedrooms() throws Exception {
        mockMvc.perform(get("/api/market/properties").param("minBedrooms", "4"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.properties[0].bedrooms").value(4));
    }

    @Test
    void whatIfComputesDeltaFromModelPrices() throws Exception {
        when(mlClient.predictBatch(anyList())).thenReturn(List.of(250000.0, 275000.0));
        String body = """
                {"base":{"square_footage":1700,"bedrooms":3,"bathrooms":2,"year_built":2000,
                 "lot_size":7200,"distance_to_city_center":4.5,"school_rating":7.8},
                 "scenario":{"square_footage":2100,"bedrooms":3,"bathrooms":2.5,"year_built":2000,
                 "lot_size":7200,"distance_to_city_center":4.5,"school_rating":8.8}}
                """;
        mockMvc.perform(post("/api/market/what-if")
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.base_price").value(250000.0))
                .andExpect(jsonPath("$.scenario_price").value(275000.0))
                .andExpect(jsonPath("$.delta").value(25000.0))
                .andExpect(jsonPath("$.delta_percent").value(10.0));
    }

    @Test
    void exportCsvHasHeaderAndRows() throws Exception {
        mockMvc.perform(get("/api/market/export.csv"))
                .andExpect(status().isOk())
                .andExpect(content().string(org.hamcrest.Matchers.containsString(
                        "id,square_footage,bedrooms")));
    }
}
