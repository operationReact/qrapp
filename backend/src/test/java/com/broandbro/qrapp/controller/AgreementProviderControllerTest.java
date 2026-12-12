package com.broandbro.qrapp.controller;
import com.broandbro.qrapp.service.AgreementLeegalityClient;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class AgreementProviderControllerTest {
 @Test void disabledProviderDoesNotReserveOrSend(){
  var db=mock(JdbcTemplate.class);var tx=mock(TransactionTemplate.class);
  var client=new AgreementLeegalityClient(new MockEnvironment(),new ObjectMapper());
  var controller=new AgreementProviderController(db,client,tx);
  assertFalse(client.enabled());
  assertEquals(503,assertThrows(ResponseStatusException.class,()->controller.submit(1L,new AgreementProviderController.Submission("company@example.invalid","operator@example.invalid",null,"fixture",true),mock(Authentication.class))).getStatusCode().value());
  verifyNoInteractions(db,tx);
 }
 @Test void productionRequiresExplicitLiveEnableAndProdProfile(){
  var env=new MockEnvironment().withProperty("app.agreements.leegality.mode","PRODUCTION").withProperty("app.agreements.leegality.auth-token","fixture-secret");
  var client=new AgreementLeegalityClient(env,new ObjectMapper());
  assertFalse(client.enabled());
  env.setActiveProfiles("prod");assertFalse(client.enabled());
  env.setProperty("app.agreements.leegality.live-enabled","true");assertTrue(client.enabled());
 }
 @Test void providerRequestContainsTwoAadhaarSignersAndOnlyExplicitStampSeries(){
  byte[] pdf={1,2,3};
  var payload=AgreementLeegalityClient.payload("BB-AGR-1-SANDBOX",pdf,"Operator","operator@example.invalid","Company","company@example.invalid","series-fixture");
  assertEquals("series-fixture",payload.get("stampSeries"));
  assertEquals("AQID",((Map<?,?>)payload.get("file")).get("file"));
  var invitees=(List<?>)payload.get("invitees");assertEquals(2,invitees.size());
  for(Object signer:invitees){
   var signatures=(List<?>)((Map<?,?>)signer).get("signatures");
   assertEquals("AADHAAR",((Map<?,?>)signatures.get(0)).get("type"));
  }
  assertFalse(AgreementLeegalityClient.payload("BB-AGR-1-SANDBOX",pdf,"Operator","operator@example.invalid","Company","company@example.invalid",null).containsKey("stampSeries"));
 }
 @Test void invalidProviderIdIsNeverUsed(){
  var json=new ObjectMapper();
  assertNull(AgreementProviderController.documentId(json.createObjectNode().put("documentId","https://malicious.example")));
  var response=json.createObjectNode();response.putObject("data").put("documentId","fixture-1");
  assertEquals("fixture-1",AgreementProviderController.documentId(response));
 }
}
