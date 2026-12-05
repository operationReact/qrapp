package com.broandbro.qrapp.cost;
import java.util.function.Supplier;
/** Attribution follows the actual provider invocation, including async worker threads. */
public final class ImageSpendContext {
 private ImageSpendContext(){}
 public record Scope(Long locationId,String operation,Long subjectId,Long batchId){}
 private static final ThreadLocal<Scope> CURRENT=new ThreadLocal<>();
 public static Scope current(){Scope s=CURRENT.get();return s==null?new Scope(null,"UNATTRIBUTED",null,null):s;}
 public static <T>T with(Long locationId,String operation,Long subjectId,Long batchId,Supplier<T> work){
  Scope before=CURRENT.get(); CURRENT.set(new Scope(locationId,operation,subjectId,batchId));
  try{return work.get();}finally{if(before==null)CURRENT.remove();else CURRENT.set(before);}
 }
}
