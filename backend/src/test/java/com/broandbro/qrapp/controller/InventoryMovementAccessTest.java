package com.broandbro.qrapp.controller;
import com.broandbro.qrapp.dto.InventoryUpdateRequest;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.enums.InventoryOperation;
import com.broandbro.qrapp.enums.InventoryAuditActionType;
import com.broandbro.qrapp.service.InventoryService;
import com.broandbro.qrapp.service.LocationAccessService;
import com.broandbro.qrapp.service.UserService;
import java.util.Optional;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class InventoryMovementAccessTest {
 @Test void unauthorizedLocationCannotChangeStock(){
  var inventory=mock(InventoryService.class);var access=mock(LocationAccessService.class);var users=mock(UserService.class);var auth=mock(Authentication.class);
  var user=User.builder().id(7L).build();
  when(auth.getName()).thenReturn("fixture");when(users.findByPhone("fixture")).thenReturn(Optional.of(user));
  when(inventory.getMenuItemLocationId(23L)).thenReturn(99L);
  doThrow(new AccessDeniedException("location_access_denied")).when(access).requireLocationAccess(user,99L);
  var controller=new InventoryController(inventory,access,users);
  var request=InventoryUpdateRequest.builder().menuItemId(23L).operation(InventoryOperation.ADD).quantity(5L).movementType(InventoryAuditActionType.PURCHASE).reason("Restock").build();
  assertThrows(AccessDeniedException.class,()->controller.recordMovement(request,auth));
  assertThrows(AccessDeniedException.class,()->controller.updateInventory(request,auth));
  assertThrows(AccessDeniedException.class,()->controller.bulkUpdateInventory(List.of(request),auth));
  verify(inventory,never()).updateInventory(any(),any());
  verify(inventory,never()).bulkUpdateInventory(any(),any());
 }
 @Test void movementDirectionCannotBeForged(){
  assertEquals(InventoryOperation.ADD,InventoryController.movementOperation(InventoryAuditActionType.PURCHASE));
  assertEquals(InventoryOperation.REMOVE,InventoryController.movementOperation(InventoryAuditActionType.WASTAGE));
  assertEquals(InventoryOperation.REMOVE,InventoryController.movementOperation(InventoryAuditActionType.DAMAGE));
  assertEquals(InventoryOperation.SET,InventoryController.movementOperation(InventoryAuditActionType.ADJUSTMENT));
  assertThrows(IllegalArgumentException.class,()->InventoryController.movementOperation(InventoryAuditActionType.ORDER_DEDUCTION));
  assertThrows(IllegalArgumentException.class,()->InventoryController.movementOperation(null));
 }
}
